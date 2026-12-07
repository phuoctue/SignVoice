"use client";
import { useEffect, useState } from "react";
import {
  avatarImageFailed, avatarImageOnline, avatarImageRetried, avatarRetryDelay, forAvatarSrc, freshAvatarImage,
} from "./avatar-image-state";

/** Failure state of one avatar <img>. It resets with the src and the mount, and retries a few times by itself. */
export function useAvatarImage(src: string) {
  const [remembered, setRemembered] = useState(() => freshAvatarImage(src));
  const state = forAvatarSrc(remembered, src);
  const delay = avatarRetryDelay(state);
  useEffect(() => {
    if (delay === undefined) return;
    const timer = setTimeout(() => setRemembered((value) => avatarImageRetried(forAvatarSrc(value, src))), delay);
    return () => clearTimeout(timer);
  }, [delay, src]);
  useEffect(() => {
    const online = () => setRemembered((value) => avatarImageOnline(forAvatarSrc(value, src)));
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [src]);
  return {
    failed: state.failed,
    /** Part of the <img> key, so every retry is a fresh request. */
    attempt: state.attempt,
    onError: () => setRemembered((value) => avatarImageFailed(forAvatarSrc(value, src))),
  };
}
