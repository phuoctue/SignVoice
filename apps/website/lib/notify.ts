import type { ExternalToast } from "sonner";

export type NotifyKind = "success" | "error" | "info" | "warning";

export type NotifyOptions = ExternalToast;

type Show = (kind: NotifyKind, message: string, options?: NotifyOptions) => void;
let show: Show | undefined;
let wake: (() => void) | undefined;
let waiting: Parameters<Show>[] = [];

/** The toaster connects once it is mounted; toasts raised earlier wait for it. */
export function connectToaster(next: Show) {
  show = next;
  for (const toast of waiting) next(...toast);
  waiting = [];
  return () => { if (show === next) show = undefined; };
}

/** Called when a toast is raised before the toaster has loaded. */
export function onToastWaiting(run: () => void) {
  wake = run;
  if (waiting.length) run();
  return () => { if (wake === run) wake = undefined; };
}

function emit(...toast: Parameters<Show>) {
  if (show) return show(...toast);
  waiting.push(toast);
  wake?.();
}

/** Typed Vietnamese toast helper backed by Sonner for the (app) route group. */
export const notify = Object.assign(
  (kind: NotifyKind, message: string, options?: NotifyOptions) => emit(kind, message, options),
  {
    success: (message: string, options?: NotifyOptions) => emit("success", message, options),
    error: (message: string, options?: NotifyOptions) => emit("error", message, options),
    info: (message: string, options?: NotifyOptions) => emit("info", message, options),
    warning: (message: string, options?: NotifyOptions) => emit("warning", message, options),
  },
);
