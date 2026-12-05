"use client";
import { useEffect, useRef } from "react";

/** One read per online event, only while this screen has a failed load. */
export function useOnlineRetry(failed: boolean, retry: () => void) {
  const current = useRef({ failed, retry });
  current.current = { failed, retry };
  useEffect(() => {
    const online = () => {
      if (!current.current.failed) return;
      current.current.failed = false;
      current.current.retry();
    };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, []);
}
