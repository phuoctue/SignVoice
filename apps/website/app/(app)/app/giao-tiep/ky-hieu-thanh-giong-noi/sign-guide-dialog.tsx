"use client";

import { CircleHelp } from "lucide-react";
import { SignRecognitionGuideDialog } from "../../../../../components/sign-recognition-guide";
import { useT } from "../../../../../lib/i18n/client";
import "./sign-guide.css";

export function SignGuideButton({ onClick }: { onClick: () => void }) {
  const c = useT("communication");
  return (
    <button
      type="button"
      className="sign-guide-trigger"
      data-testid="sign-guide-trigger"
      aria-label={c("signGuideButtonAria")}
      title={c("signGuideButtonLabel")}
      onClick={onClick}
    >
      <CircleHelp size={18} aria-hidden="true" />
      <span className="sign-guide-trigger-text">{c("signGuideButtonLabel")}</span>
    </button>
  );
}

export function SignGuideModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <SignRecognitionGuideDialog open={open} onClose={onClose} />;
}
