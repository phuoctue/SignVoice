"use client";

import { ArrowRight, BookOpen } from "lucide-react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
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
import { Button } from "./ui-app/button";
import "./first-run.css";

const FirstRun = dynamic(() => import("./first-run").then((module) => module.FirstRun), { ssr: false });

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
        <section
          className="first-run-next-banner"
          aria-label="Bước tiếp theo sau hướng dẫn"
          data-testid="first-run-next-action"
        >
          <p className="first-run-next-banner-copy" role="status">
            {activeNextAction.reason === "complete"
              ? "Đã sẵn sàng cho bài học đầu tiên. Chọn một chủ đề đang xuất bản để bắt đầu."
              : "Bạn đã bỏ qua hướng dẫn — vẫn có thể bắt đầu học ngay mà không cần camera."}
          </p>
          <div className="first-run-next-banner-actions">
            <Button asChild className="first-run-next-cta">
              <AppLink
                href="/app/tu-dien"
                data-testid="first-run-next-lesson"
                onClick={() => setNextAction(null)}
              >
                <BookOpen size={16} aria-hidden="true" />
                <span>Chọn bài học đầu tiên</span>
                <ArrowRight size={16} aria-hidden="true" />
              </AppLink>
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="first-run-next-dismiss"
              onClick={() => setNextAction(null)}
            >
              Đóng
            </Button>
          </div>
        </section>
      )}
    </>
  );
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
      } catch {
        window.dispatchEvent(new CustomEvent(onboardingEvent, { detail: { id, force: true } }));
        setError("Chưa lưu được trạng thái hướng dẫn trên trình duyệt này, nhưng bạn vẫn có thể xem hướng dẫn và học bình thường.");
      }
    }}>Xem lại hướng dẫn bắt đầu</Button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
