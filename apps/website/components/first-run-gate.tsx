"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { needsOnboarding, onboardingEvent, onboardingKey } from "../lib/first-run";
import { useAppAccount } from "./app-session-guard";
import { Button } from "./ui-app/button";

const FirstRun = dynamic(() => import("./first-run").then((module) => module.FirstRun), { ssr: false });

export function FirstRunGate() {
  const { id, isGuest } = useAppAccount();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const check = () => {
      try { setOpen(!!id && !isGuest && needsOnboarding(window.localStorage, id)); }
      catch { setOpen(false); }
    };
    check();
    window.addEventListener(onboardingEvent, check);
    window.addEventListener("storage", check);
    return () => {
      window.removeEventListener(onboardingEvent, check);
      window.removeEventListener("storage", check);
    };
  }, [id, isGuest]);
  return open && id && !isGuest ? <FirstRun key={id} close={() => setOpen(false)} /> : null;
}

export function FirstRunReset() {
  const { id, isGuest } = useAppAccount();
  const [error, setError] = useState("");
  if (!id || isGuest) return null;
  return <div>
    <Button variant="outline" style={{ maxWidth: "100%", whiteSpace: "normal", textAlign: "left" }} onClick={() => {
      try {
        window.localStorage.setItem(onboardingKey(id), "pending");
        window.dispatchEvent(new Event(onboardingEvent));
        setError("");
      } catch { setError("Chưa lưu được hướng dẫn. Hãy cho phép lưu dữ liệu rồi thử lại."); }
    }}>Xem lại hướng dẫn bắt đầu</Button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
