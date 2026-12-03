"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type AnswerMask, answerMaskRectsForKind } from "../../lib/learning-text";
import { Button } from "../ui-app/button";
import {
  type AnswerMaskBox,
  computeVideoMaskRect,
  type VideoMaskRect,
} from "../../app/(app)/app/tu-dien/study-model";

export type { AnswerMaskBox, VideoMaskRect };
export { computeVideoMaskRect };

export function SignVideo({ src, poster, label, describedBy, maskAnswer = false, answerMask }: {
  src: string;
  poster?: string;
  label: string;
  describedBy?: string;
  maskAnswer?: AnswerMask;
  answerMask?: AnswerMaskBox;
}) {
  const [failed, setFailed] = useState(false);
  const [frame, setFrame] = useState<{
    box: VideoMaskRect;
    media: { width: number; height: number };
    objectFit: string;
  }>();
  const masks = answerMaskRectsForKind(maskAnswer, answerMask);
  const hasBottomMask = maskAnswer === true || maskAnswer === "VIESIGN_BOTTOM_RIGHT";
  const [playing, setPlaying] = useState(false);
  const [playback, setPlayback] = useState({ position: 0, duration: 0 });
  const videoRef = useRef<HTMLVideoElement>(null);
  const posterSizeRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });

  const updateMask = useCallback(() => {
    if (!maskAnswer) {
      setFrame(undefined);
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    const width = video.clientWidth;
    const height = video.clientHeight;
    if (width <= 0 || height <= 0) return;
    const media = video.videoWidth > 0 && video.videoHeight > 0
      ? { width: video.videoWidth, height: video.videoHeight }
      : posterSizeRef.current;
    const objectFit = typeof window !== "undefined" ? window.getComputedStyle(video).objectFit || "contain" : "contain";
    setFrame({ box: { left: video.offsetLeft, top: video.offsetTop, width, height }, media, objectFit });
  }, [maskAnswer]);

  useEffect(() => {
    posterSizeRef.current = { width: 0, height: 0 };
    if (!maskAnswer) {
      setFrame(undefined);
      return;
    }
    updateMask();
    const video = videoRef.current;
    let observer: ResizeObserver | undefined;
    if (video && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => updateMask());
      observer.observe(video);
    }
    window.addEventListener("resize", updateMask);

    let cancelled = false;
    if (poster) {
      const probe = new Image();
      probe.onload = () => {
        if (cancelled) return;
        posterSizeRef.current = { width: probe.naturalWidth, height: probe.naturalHeight };
        updateMask();
      };
      probe.src = poster;
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      window.removeEventListener("resize", updateMask);
    };
  }, [maskAnswer, poster, updateMask]);

  function updatePlayback(video: HTMLVideoElement) {
    if (hasBottomMask) setPlayback({ position: video.currentTime, duration: video.duration || 0 });
  }

  return <>
    <div className="video-player" style={maskAnswer ? { position: "relative" } : undefined}>
      {/* biome-ignore lint/a11y/useMediaCaption: The approved DTO has no caption track; editorial movement instructions come from the entry. */}
      <video
        ref={videoRef}
        className="sign-video"
        src={src}
        poster={poster}
        aria-label={label}
        aria-describedby={describedBy}
        controls={!hasBottomMask}
        playsInline
        preload={maskAnswer && !poster ? "metadata" : "none"}
        controlsList={maskAnswer ? "nofullscreen nodownload" : undefined}
        disablePictureInPicture={Boolean(maskAnswer) || undefined}
        onLoadedMetadata={({ currentTarget }) => { updateMask(); updatePlayback(currentTarget); }}
        onTimeUpdate={({ currentTarget }) => updatePlayback(currentTarget)}
        onResize={updateMask}
        onError={() => setFailed(true)}
        onPlay={() => { setFailed(false); updateMask(); if (hasBottomMask) setPlaying(true); }}
        onPause={() => { if (hasBottomMask) setPlaying(false); }}
      />
      {masks.map((mask) => {
        const rect = frame && computeVideoMaskRect(frame.box, frame.media, mask, frame.objectFit);
        return <span
          key={`${mask.x}:${mask.y}`}
          className="sign-video-answer-mask"
          data-testid="sign-video-answer-mask"
          aria-hidden="true"
          style={{
            position: "absolute",
            pointerEvents: "none",
            zIndex: 2,
            backgroundColor: mask.color,
            ...(rect
              ? {
                  left: `${rect.left}px`,
                  top: `${rect.top}px`,
                  width: `${rect.width}px`,
                  height: `${rect.height}px`,
                }
              : {
                  left: `${mask.x * 100}%`,
                  top: `${mask.y * 100}%`,
                  width: `${mask.w * 100}%`,
                  height: `${mask.h * 100}%`,
                }),
          }}
        />;
      })}
    </div>
    {hasBottomMask && (
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Button type="button" size="sm" variant="outline" onClick={() => {
          const video = videoRef.current;
          if (!video) return;
          if (video.paused) void video.play().catch(() => setFailed(true));
          else video.pause();
        }}>
          {playing ? "Tạm dừng" : "Phát video"}
        </Button>
        <input type="range" aria-label="Vị trí phát video" min={0} max={playback.duration || 1}
          step={0.1} value={playback.position} disabled={!playback.duration} style={{ minWidth: 0, flex: 1 }}
          onChange={({ currentTarget }) => {
            if (videoRef.current) {
              videoRef.current.currentTime = currentTarget.valueAsNumber;
              updatePlayback(videoRef.current);
            }
          }}
        />
      </div>
    )}
    {failed && <p className="video-error" role="alert">Không phát được video. Vui lòng thử lại.</p>}
  </>;
}
