import { type ExternalToast, toast } from "sonner";

export type NotifyKind = "success" | "error" | "info" | "warning";

export type NotifyOptions = ExternalToast;

function emit(kind: NotifyKind, message: string, options?: NotifyOptions) {
  return toast[kind](message, options);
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
