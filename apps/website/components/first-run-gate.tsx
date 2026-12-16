"use client";
import { useT } from "../lib/i18n/client";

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
import { useAppAccount } from "./app-session-guard";
import { Button } from "./ui-app/button";
import "./first-run.css";

const FirstRun = dynamic(() => import("./first-run").then((module) => module.FirstRunWithMessages), { ssr: false });
const FirstRunNextAction = dynamic(() => import("./first-run").then((module) => module.FirstRunNextAction), { ssr: false });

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
      {isOpen && <FirstRun key={id} close={handleClose} />}
      {activeNextAction && (
        <FirstRunNextAction reason={activeNextAction.reason} dismiss={() => setNextAction(null)} />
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
