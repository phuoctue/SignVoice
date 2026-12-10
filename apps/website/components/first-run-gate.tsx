"use client";
import { useT } from "../lib/i18n/client";

import { ArrowRight, BookOpen } from "lucide-react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "../lib/i18n/app-navigation";
import { useEffect, useState } from "react";
import {
  type FirstRunCloseReason,
  isLearningEntryPath,
  needsOnboarding,
  onboardingEvent,
  onboardingKey,
  resolveFirstRunNextAction,
} from "../lib/first-run";
import { AppLink } from "./app-link";
import { useAppAccount } from "./app-session-guard";
import { LearningStudyMessages } from "./learning-study-messages";
import { Button } from "./ui-app/button";
import "./first-run.css";

const FirstRun = dynamic(() => import("./first-run").then((module) => module.FirstRun), { ssr: false });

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

export function FirstRunGate() {
  const { id, isGuest } = useAppAccount();
  const pathname = usePathname();
  const router = useRouter();
  const [openForId, setOpenForId] = useState<string | null>(null);
  const [nextAction, setNextAction] = useState<{ id: string; reason: FirstRunCloseReason } | null>(null);

  useEffect(() => {
    setNextAction((previous) => (previous?.id === id ? previous : null));
    const check = (event?: Event) => {
      if (!id || isGuest) {
        setOpenForId(null);
        return;
      }
      const detail = event instanceof CustomEvent ? (event.detail as { id?: string; force?: boolean } | null) : null;
      if (detail?.force === true && detail.id === id) {
        setOpenForId(id);
        setNextAction(null);
        return;
      }
      try {
        setOpenForId(needsOnboarding(window.localStorage, id) ? id : null);
      } catch {
        setOpenForId(null);
      }
    };
    check();
    window.addEventListener(onboardingEvent, check);
    window.addEventListener("storage", check);
    return () => {
      window.removeEventListener(onboardingEvent, check);
      window.removeEventListener("storage", check);
    };
  }, [id, isGuest]);

  useEffect(() => {
    if (isLearningEntryPath(pathname)) {
      setNextAction(null);
    }
  }, [pathname]);

  const isOpen = !!id && !isGuest && openForId === id;
  const activeNextAction = !isOpen && id && !isGuest && nextAction?.id === id ? nextAction : null;

  function handleClose(reason: FirstRunCloseReason) {
    setOpenForId(null);
    if (!id || isGuest) return;
    const action = resolveFirstRunNextAction(reason, pathname);
    if (action === "navigate") {
      setNextAction(null);
      router.push("/app/tu-dien");
    } else if (action === "banner") {
      setNextAction({ id, reason });
    } else {
      setNextAction(null);
    }
  }

  return (
    <>
      {isOpen && (
        <LearningStudyMessages>
          <FirstRun key={id} close={handleClose} />
        </LearningStudyMessages>
      )}
      {activeNextAction && (
        <LearningStudyMessages>
          <NextActionBanner reason={activeNextAction.reason} dismiss={() => setNextAction(null)} />
        </LearningStudyMessages>
      )}
    </>
  );
}

export function FirstRunReset() {
  const t = useT("app");
  const { id, isGuest } = useAppAccount();
  const [error, setError] = useState("");
  if (!id || isGuest) return null;
  return <div>
    <Button variant="outline" style={{ maxWidth: "100%", whiteSpace: "normal", textAlign: "left" }} onClick={() => {
      try {
        window.localStorage.setItem(onboardingKey(id), "pending");
        window.dispatchEvent(new Event(onboardingEvent));
        setError("");
      } catch {
        window.dispatchEvent(new CustomEvent(onboardingEvent, { detail: { id, force: true } }));
        setError(t("onboardingPreferenceFailed"));
      }
    }}>{t("restartOnboarding")}</Button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
