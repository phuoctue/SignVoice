"use client";

import {
  ArrowRight,
  BookOpen,
  Camera,
  Check,
  Clock,
  Flame,
  PlayCircle,
  ShieldCheck,
  Sprout,
  Trophy,
  Zap,
} from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { record } from "../lib/auth-session";
import { useT } from "../lib/i18n/client";
import { finishOnboarding, type FirstRunCloseReason } from "../lib/first-run";
import { AppLink } from "./app-link";
import { useAppAccount } from "./app-session-guard";
import { FirstRunHeroArt, RewardLadderArt } from "./first-run-art";
import {
  DAILY_GOAL_OPTIONS,
  FIRST_RUN_STEPS,
  REWARD_LADDER,
  type GoalTone,
} from "./first-run-data";
import { LearningStudyMessages } from "./learning-study-messages";
import { SignRecognitionGuideContent } from "./sign-recognition-guide";
import { Button } from "./ui-app/button";
import "./first-run.css";

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function GoalIcon({ tone }: { tone: GoalTone }) {
  if (tone === "teal") return <Sprout size={20} aria-hidden="true" />;
  if (tone === "primary") return <Flame size={20} aria-hidden="true" />;
  return <Zap size={20} aria-hidden="true" />;
}

export function FirstRun({ close }: { close: (reason: FirstRunCloseReason) => void }) {
  const t = useT("learningStudy");
  const { id, request } = useAppAccount();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const goalRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const alive = useRef(true);
  const action = useRef<AbortController | null>(null);
  const cameraPending = useRef(false);
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState(1);
  const [saving, setSaving] = useState(false);
  const [camera, setCamera] = useState("");
  const [cameraReady, setCameraReady] = useState(false);
  const [error, setError] = useState("");
  const [keyboardFocus, setKeyboardFocus] = useState(false);

  const currentStep = FIRST_RUN_STEPS[step];
  const progressPercent = Math.round(((step + 1) / FIRST_RUN_STEPS.length) * 100);

  useEffect(() => {
    alive.current = true;
    const previous = document.activeElement;
    dialog.current?.showModal();
    const markKeyboard = () => setKeyboardFocus(true);
    const markPointer = () => setKeyboardFocus(false);
    window.addEventListener("keydown", markKeyboard, true);
    window.addEventListener("pointerdown", markPointer, true);
    return () => {
      alive.current = false;
      action.current?.abort();
      window.removeEventListener("keydown", markKeyboard, true);
      window.removeEventListener("pointerdown", markPointer, true);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    if (heading.current?.textContent === t(`step_${FIRST_RUN_STEPS[step].id}_title`)) {
      heading.current.focus();
    }
  }, [step, t]);

  function finish(reason: FirstRunCloseReason) {
    try {
      if (id) finishOnboarding(window.localStorage, id);
    } catch {
      /* Closing stays possible when storage is blocked; settings can retry later. */
    }
    alive.current = false;
    action.current?.abort();
    close(reason);
  }

  function handleDialogKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Tab" || !dialog.current) return;
    const focusables = Array.from(
      dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
    ).filter((el) => el.offsetWidth > 0 && el.offsetHeight > 0);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !dialog.current.contains(active) || active === heading.current) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleGoalKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (saving) return;
    const count = DAILY_GOAL_OPTIONS.length;
    let nextIndex: number | null = null;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIndex = (index + 1) % count;
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIndex = (index - 1 + count) % count;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      setGoal(nextIndex);
      goalRefs.current[nextIndex]?.focus();
    }
  }

  async function saveGoal() {
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setSaving(true);
    setError("");
    try {
      const { newWords, reviewWords } = DAILY_GOAL_OPTIONS[goal];
      await request("/api/v1/learning/goals", record, {
        method: "PATCH",
        body: { newWords, reviewWords },
        signal: controller.signal,
      });
      if (alive.current && !controller.signal.aborted) setStep(1);
    } catch {
      if (alive.current) {
        setError(t("couldnTSaveYourGoal"));
      }
    } finally {
      action.current = null;
      if (alive.current) setSaving(false);
    }
  }

  async function allowCamera() {
    if (cameraPending.current) return;
    cameraPending.current = true;
    setCameraReady(false);
    setCamera(t("waitingForCameraPermission"));
    try {
      // Permission only: stop every track immediately, including a late grant after skip.
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      for (const track of stream.getTracks()) track.stop();
      if (alive.current) {
        setCameraReady(true);
        setCamera(t("cameraIsReadyItOnly"));
      }
    } catch {
      if (alive.current) {
        setCameraReady(false);
        setCamera(t("couldnTOpenTheCamera"));
      }
    } finally {
      cameraPending.current = false;
    }
  }

  return (
    <dialog
      ref={dialog}
      className="first-run"
      aria-labelledby="first-run-title"
      aria-describedby="first-run-subtitle"
      onCancel={(event) => {
        event.preventDefault();
        finish("skip");
      }}
      onKeyDown={handleDialogKeyDown}
    >
      <header className="first-run-header">
        <div className="first-run-head-top">
          <p className="first-run-brand">
            <span>{t("getStartedWithSignVoice")}</span>
            <span className="first-run-step-pill">
              {t("stepPill", { current: step + 1, total: FIRST_RUN_STEPS.length })}
            </span>
          </p>
          <Button variant="ghost" className="first-run-skip" onClick={() => finish("skip")}>
            {t("skipTheTour")}
          </Button>
        </div>
        <div className="first-run-stepper">
          <div
            className="first-run-track"
            role="progressbar"
            aria-label={t("gettingStartedProgress")}
            aria-valuemin={1}
            aria-valuemax={FIRST_RUN_STEPS.length}
            aria-valuenow={step + 1}
          >
            <div className="first-run-track-fill" style={{ width: `${progressPercent}%` }} />
          </div>
          <ol className="first-run-dots" aria-hidden="true">
            {FIRST_RUN_STEPS.map((item, index) => (
              <li
                key={item.id}
                className={`first-run-dot-item${index === step ? " is-active" : index < step ? " is-done" : ""}`}
              >
                <span className="first-run-dot">
                  {index < step ? <Check size={12} strokeWidth={3} /> : index + 1}
                </span>
                <span className="first-run-dot-label">{t(`step_${item.id}_shortLabel`)}</span>
              </li>
            ))}
          </ol>
        </div>
      </header>

      <div ref={body} className="first-run-body">
        <div key={step} className="first-run-stage">
          <div className="first-run-hero" data-tone={currentStep.tone}>
            <div className="first-run-hero-copy">
              <h2
                id="first-run-title"
                ref={heading}
                tabIndex={-1}
                data-keyboard-focus={keyboardFocus ? "true" : "false"}
              >
                {t(`step_${currentStep.id}_title`)}
              </h2>
              <p id="first-run-subtitle" className="first-run-subtitle">
                {t(`step_${currentStep.id}_subtitle`)}
              </p>
            </div>
            <div className="first-run-hero-art">
              <FirstRunHeroArt step={currentStep.id} />
            </div>
          </div>

          {step === 0 && (
            <>
              <fieldset className="first-run-goal-fieldset" disabled={saving}>
                <legend className="first-run-section-label">{t("wordsPerDay")}</legend>
                <div className="first-run-goal-list">
                {DAILY_GOAL_OPTIONS.map((option, index) => {
                  const selected = goal === index;
                  return (
                    <button
                      key={option.newWords}
                      ref={(node) => {
                        goalRefs.current[index] = node;
                      }}
                      type="button"
                      aria-pressed={selected}
                      className={`first-run-goal-card${selected ? " is-selected" : ""}`}
                      onClick={() => setGoal(index)}
                      onKeyDown={(event) => handleGoalKeyDown(event, index)}
                    >
                      <span className="first-run-goal-icon" data-tone={option.tone} aria-hidden="true">
                        <GoalIcon tone={option.tone} />
                      </span>
                      <span className="first-run-goal-text">
                        <span className="first-run-goal-title-row">
                          <span className="first-run-goal-title">
                            {t("goalTitle", { newWords: option.newWords, reviewWords: option.reviewWords })}
                          </span>
                          {option.recommended && <span className="first-run-rec-tag">{t("suggested")}</span>}
                        </span>
                        <span className="first-run-goal-meta">
                          <span className="first-run-goal-estimate">
                            <Clock size={13} aria-hidden="true" />
                            {t(`goal${index as 0 | 1 | 2}_estimate`)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{t(`goal${index as 0 | 1 | 2}_pace`)}</span>
                        </span>
                      </span>
                      <span className="first-run-goal-check" aria-hidden="true">
                        <Check size={14} strokeWidth={3} />
                      </span>
                    </button>
                  );
                })}
                </div>
              </fieldset>
              {error && (
                <p role="alert" className="first-run-alert">
                  {error}
                </p>
              )}
            </>
          )}

          {step === 1 && (
            <>
              <div className="first-run-info-grid">
                <div className="first-run-info-card">
                  <span className="first-run-info-icon" aria-hidden="true">
                    <ShieldCheck size={18} />
                  </span>
                  <div>
                    <h3>{t("processedOnYourDevice")}</h3>
                    <p>
                      {t("duringLessonPracticeImagesAre")}
                    </p>
                  </div>
                </div>
                <div className="first-run-info-card">
                  <span className="first-run-info-icon" aria-hidden="true">
                    <PlayCircle size={18} />
                  </span>
                  <div>
                    <h3>{t("atYourOwnPace")}</h3>
                    <p>
                      {t("youCanSkipThisAnd")}
                    </p>
                  </div>
                </div>
              </div>
              <div className="first-run-camera-panel">
                <Button variant="outline" onClick={() => void allowCamera()}>
                  <Camera size={16} aria-hidden="true" />
                  {t("allowCamera")}
                </Button>
                <p
                  role="status"
                  className={`first-run-camera-status${cameraReady ? " is-ready" : ""}`}
                >
                  {camera}
                </p>
              </div>
            </>
          )}

          {step === 2 && <SignRecognitionGuideContent />}

          {step === 3 && (
            <>
              <ol className="first-run-tour">
                <li>
                  <div className="first-run-tour-head">
                    <span className="first-run-tour-badge" aria-hidden="true">1</span>
                    <strong>{t("lessonsPractice")}</strong>
                  </div>
                  <p>{t("pickATopicWatchThe")}</p>
                </li>
                <li>
                  <div className="first-run-tour-head">
                    <span className="first-run-tour-badge" aria-hidden="true">2</span>
                    <strong>Camera</strong>
                  </div>
                  <p>{t("whenYouReReadyTurn")}</p>
                </li>
                <li>
                  <div className="first-run-tour-head">
                    <span className="first-run-tour-badge" aria-hidden="true">3</span>
                    <strong>{t("review")}</strong>
                  </div>
                  <p>{t("comeBackEachDayTo")}</p>
                </li>
              </ol>

              <section className="first-run-rewards" aria-labelledby="first-run-rewards-heading">
                <div className="first-run-rewards-head">
                  <h3 id="first-run-rewards-heading" className="first-run-rewards-title">
                    <Trophy size={16} aria-hidden="true" />
                    {t("rewardsForLearning")}
                  </h3>
                  <span className="first-run-rewards-kinds-chip">
                    {t("unlockThemWithAStudy")}
                  </span>
                </div>
                <ol className="first-run-ladder">
                  {REWARD_LADDER.map((item) => (
                    <li
                      key={item.days}
                      className="first-run-ladder-row"
                      data-tier={item.tier}
                    >
                      <RewardLadderArt item={item} />
                      <div className="first-run-ladder-copy">
                        <div className="first-run-ladder-top">
                          <span className="first-run-ladder-milestone">{t(`reward${item.days}_milestone` as never)}</span>
                          <span className="first-run-ladder-kinds">{t(`reward${item.days}_kinds` as never)}</span>
                        </div>
                        <p className="first-run-ladder-desc">{t(`reward${item.days}_copy` as never)}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
              <p className="first-run-next-hint">
                {t("nextPickAPublishedTopic")}
              </p>
            </>
          )}
        </div>
      </div>

      <footer className="first-run-actions">
        <div className="first-run-actions-secondary">
          {step > 0 && (
            <Button
              variant="outline"
              onClick={() => {
                setStep(step - 1);
                setError("");
              }}
            >
              {t("back")}
            </Button>
          )}
          {step === 0 && (
            <Button
              variant="ghost"
              onClick={() => {
                action.current?.abort();
                setStep(1);
              }}
            >
              {t("skipThisStep")}
            </Button>
          )}
        </div>
        <Button
          className="first-run-primary-btn"
          disabled={step === 0 && saving}
          onClick={() => (step === 0 ? void saveGoal() : step < FIRST_RUN_STEPS.length - 1 ? setStep(step + 1) : finish("complete"))}
        >
          {step === 0 ? (saving ? t("saving") : t("saveAndContinue")) : step < FIRST_RUN_STEPS.length - 1 ? t("continue") : t("startLearning")}
        </Button>
      </footer>
    </dialog>
  );
}

export function FirstRunWithMessages({ close }: { close: (reason: FirstRunCloseReason) => void }) {
  return (
    <LearningStudyMessages>
      <FirstRun close={close} />
    </LearningStudyMessages>
  );
}

function NextActionBanner({ reason, dismiss }: { reason: FirstRunCloseReason; dismiss: () => void }) {
  const t = useT("learningStudy");
  return (
    <section
      className="first-run-next-banner"
      aria-label={t("nextStepsAfterTheTour")}
      data-testid="first-run-next-action"
    >
      <p className="first-run-next-banner-copy" role="status">
        {reason === "complete"
          ? t("youReReadyForYour")
          : t("youSkippedTheTourYou")}
      </p>
      <div className="first-run-next-banner-actions">
        <Button asChild className="first-run-next-cta">
          <AppLink
            href="/app/tu-dien"
            data-testid="first-run-next-lesson"
            onClick={() => dismiss()}
          >
            <BookOpen size={16} aria-hidden="true" />
            <span>{t("chooseYourFirstLesson")}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </AppLink>
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="first-run-next-dismiss"
          onClick={() => dismiss()}
        >
          {t("close")}
        </Button>
      </div>
    </section>
  );
}

export function FirstRunNextAction({ reason, dismiss }: { reason: FirstRunCloseReason; dismiss: () => void }) {
  return (
    <LearningStudyMessages>
      <NextActionBanner reason={reason} dismiss={dismiss} />
    </LearningStudyMessages>
  );
}
