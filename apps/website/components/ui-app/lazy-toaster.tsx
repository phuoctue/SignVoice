"use client";

import { useEffect, useState } from "react";
import { onToastWaiting } from "../../lib/notify";
import type { AppToaster } from "./sonner";

/** Load on the first queued toast; connecting the live region then flushes it exactly once. */
export function LazyToaster() {
  const [Toaster, setToaster] = useState<typeof AppToaster>();
  useEffect(() => {
    const load = () => {
      // A failed download is retried by the next toast.
      import("./sonner").then((module) => setToaster(() => module.AppToaster)).catch(() => {});
    };
    return onToastWaiting(load);
  }, []);
  return Toaster ? <Toaster /> : null;
}
