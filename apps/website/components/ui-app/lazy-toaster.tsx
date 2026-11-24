"use client";

import { useEffect, useState } from "react";
import { onToastWaiting } from "../../lib/notify";
import { onIdle } from "../../lib/on-idle";
import type { AppToaster } from "./sonner";

/** Loads the toast library with the first toast, or once the page is idle so its live region is ready. */
export function LazyToaster() {
  const [Toaster, setToaster] = useState<typeof AppToaster>();
  useEffect(() => {
    const load = () => {
      // A failed download is retried by the next toast.
      import("./sonner").then((module) => setToaster(() => module.AppToaster)).catch(() => {});
    };
    const cancelIdle = onIdle(load);
    const cancelWaiting = onToastWaiting(load);
    return () => { cancelIdle(); cancelWaiting(); };
  }, []);
  return Toaster ? <Toaster /> : null;
}
