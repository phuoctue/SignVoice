"use client";

import {
  ArrowRight,
  Hand,
  Lightbulb,
  MessageSquareText,
  ScanFace,
  ShieldCheck,
  Timer,
  Video,
  X,
} from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useT } from "../lib/i18n/client";
import { FirstRunHeroArt } from "./first-run-art";
import { SIGN_GUIDE_SECTION_IDS, type SignGuideSectionId } from "./first-run-data";
import { LearningStudyMessages } from "./learning-study-messages";
import { Button } from "./ui-app/button";
import "./first-run.css";
import "./sign-recognition-guide.css";

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function FingerCountSvg({ count }: { count: 1 | 2 | 3 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={20}
      height={20}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="sign-rec-finger-svg"
      aria-hidden="true"
    >
      {count === 1 && (
        <>
          <path d="M10.5 13V4.5a1.5 1.5 0 0 1 3 0V12" />
          <path d="M13.5 11.5a1.4 1.4 0 0 1 2.8 0V13" />
          <path d="M16.3 12.6a1.3 1.3 0 0 1 2.2 1V16a6 6 0 0 1-11.2 3L5.6 15.5a1.4 1.4 0 0 1 2.1-1.8l2.8 2" />
        </>
      )}
      {count === 2 && (
        <>
          <path d="M9.6 13.2 8.2 5a1.5 1.5 0 0 1 3-.5l1 8" />
          <path d="M12.2 12.5 13.5 4.5a1.5 1.5 0 0 1 3 .5L15 13.2" />
          <path d="M15 12.8a1.4 1.4 0 0 1 2.7.9V16a6 6 0 0 1-11.2 3l-1.5-3.4a1.4 1.4 0 0 1 2.1-1.8l2.5 1.9" />
        </>
      )}
      {count === 3 && (
        <>
          <path d="M8.6 13.4 7.5 6.2a1.4 1.4 0 0 1 2.8-.4l.9 7.2" />
          <path d="M11.2 13V4.5a1.4 1.4 0 0 1 2.8 0V13" />
          <path d="M14 13l.9-7a1.4 1.4 0 0 1 2.8.4l-1 7.1" />
          <path d="M16.7 13.2a1.3 1.3 0 0 1 2.1 1.1V16a6 6 0 0 1-11.3 3l-1.4-3.3a1.4 1.4 0 0 1 2.1-1.7l.6.5" />
        </>
      )}
    </svg>
  );
}

function SectionIcon({ id }: { id: SignGuideSectionId }) {
  switch (id) {
    case "prepare":
      return <ScanFace size={16} aria-hidden="true" />;
    case "camera":
      return <Video size={16} aria-hidden="true" />;
    case "round":
      return <Timer size={16} aria-hidden="true" />;
    case "select":
      return <Hand size={16} aria-hidden="true" />;
    case "sentence":
      return <MessageSquareText size={16} aria-hidden="true" />;
    case "troubleshoot":
      return <Lightbulb size={16} aria-hidden="true" />;
  }
}

/** Shared detailed sign-recognition guide rendered inside FirstRun step 3 and the '?' dialog. */
export function SignRecognitionGuideContent() {
  const t = useT("learningStudy");
  return (
    <div className="sign-rec-guide" data-testid="sign-recognition-guide-content">
      <ol className="sign-rec-list">
        {SIGN_GUIDE_SECTION_IDS.map((id, index) => (
          <li key={id} className="sign-rec-item">
            <div className="sign-rec-item-head">
              <span className="sign-rec-num" aria-hidden="true">
                {index + 1}
              </span>
              <span className="sign-rec-icon" aria-hidden="true">
                <SectionIcon id={id} />
              </span>
              <h3>{t(`signGuide_${id}_title`)}</h3>
            </div>
            <p>{t(`signGuide_${id}_body`)}</p>

            {id === "round" && (
              <div className="sign-rec-flow-strip" aria-hidden="true">
                <span className="sign-rec-dial">3 · 2 · 1</span>
                <ArrowRight size={15} className="sign-rec-arrow" />
                <div className="sign-rec-bar-wrap">
                  <div className="sign-rec-bar-meta">
                    <span className="sign-rec-bar-lead">
                      <span className="sign-rec-dot" />
                      <span>{t("signGuideRecordBarLabel")}</span>
                    </span>
                    <span>~4s</span>
                  </div>
                  <div className="sign-rec-bar">
                    <span />
                  </div>
                </div>
              </div>
            )}

            {id === "select" && (
              <div className="sign-rec-fingers" aria-hidden="true">
                {([1, 2, 3] as const).map((rank) => (
                  <div
                    key={rank}
                    className="sign-rec-finger-card"
                    data-active={rank === 1 ? "true" : undefined}
                  >
                    <span className="sign-rec-finger-top">
                      <FingerCountSvg count={rank} />
                      <span>{rank}</span>
                    </span>
                    <span className="sign-rec-finger-label">{t(`signGuideFinger${rank}`)}</span>
                    <span className="sign-rec-finger-fill">
                      <span style={{ width: rank === 1 ? "78%" : "0%" }} />
                    </span>
                  </div>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>

      <div className="sign-rec-privacy" role="note">
        <ShieldCheck size={16} aria-hidden="true" />
        <p>{t("signGuidePrivacyLine")}</p>
      </div>
    </div>
  );
}

function SignRecognitionGuideModalInner({ onClose }: { onClose: () => void }) {
  const t = useT("learningStudy");
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [keyboardFocus, setKeyboardFocus] = useState(false);

  useEffect(() => {
    const previous = document.activeElement;
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    heading.current?.focus();
    const markKeyboard = () => setKeyboardFocus(true);
    const markPointer = () => setKeyboardFocus(false);
    window.addEventListener("keydown", markKeyboard, true);
    window.addEventListener("pointerdown", markPointer, true);
    return () => {
      window.removeEventListener("keydown", markKeyboard, true);
      window.removeEventListener("pointerdown", markPointer, true);
      if (node?.open) node.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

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

  return (
    <dialog
      ref={dialog}
      className="first-run sign-rec-dialog"
      data-testid="sign-guide-dialog"
      aria-labelledby="sign-guide-modal-title"
      aria-describedby="sign-guide-modal-subtitle"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={handleDialogKeyDown}
    >
      <header className="first-run-header">
        <div className="first-run-head-top">
          <p className="first-run-brand">
            <span>{t("getStartedWithSignVoice")}</span>
          </p>
          <Button
            type="button"
            variant="ghost"
            className="first-run-skip"
            data-testid="sign-guide-close-top"
            aria-label={t("close")}
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
            <span>{t("close")}</span>
          </Button>
        </div>
      </header>

      <div className="first-run-body">
        <div className="first-run-stage">
          <div className="first-run-hero" data-tone="blue">
            <div className="first-run-hero-copy">
              <h2
                id="sign-guide-modal-title"
                ref={heading}
                tabIndex={-1}
                data-keyboard-focus={keyboardFocus ? "true" : "false"}
              >
                {t("step_sign_title")}
              </h2>
              <p id="sign-guide-modal-subtitle" className="first-run-subtitle">
                {t("step_sign_subtitle")}
              </p>
            </div>
            <div className="first-run-hero-art">
              <FirstRunHeroArt step="sign" />
            </div>
          </div>
          <SignRecognitionGuideContent />
        </div>
      </div>

      <footer className="first-run-actions">
        <Button
          type="button"
          className="first-run-primary-btn"
          data-testid="sign-guide-done"
          onClick={onClose}
        >
          {t("close")}
        </Button>
      </footer>
    </dialog>
  );
}

/** Reopenable dialog for the sign-to-voice '?' button showing the exact same wizard step content. */
export function SignRecognitionGuideDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <LearningStudyMessages>
      <SignRecognitionGuideModalInner onClose={onClose} />
    </LearningStudyMessages>
  );
}
