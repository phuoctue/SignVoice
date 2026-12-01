"use client";

import { useEffect, useState } from "react";
import { onToastWaiting } from "../../lib/notify";
import { onIdle } from "../../lib/on-idle";
import type { AppToaster } from "./sonner";

/** Preload while online and idle so an offline warning needs no new download. */
export function LazyToaster() {
  const [Toaster, setToaster] = useState<typeof AppToaster>();
  useEffect(() => {
    const load = () => {
      // A failed download is retried by the next toast.
      import("./sonner").then((module) => setToaster(() => module.AppToaster)).catch(() => {});
    };
    const stopWaiting = onToastWaiting(load);
    const cancelIdle = onIdle(load);
    return () => { stopWaiting(); cancelIdle(); };
  }, []);
  return Toaster ? <Toaster /> : null;
}
