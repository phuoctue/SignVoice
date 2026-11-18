"use client";

import { useState } from "react";

export function SignVideo({ src, poster, label }: {
  src: string;
  poster?: string;
  label: string;
}) {
  const [failed, setFailed] = useState(false);

  return <>
    <div className="video-player">
      {/* biome-ignore lint/a11y/useMediaCaption: The approved DTO has no caption track; editorial movement instructions come from the entry. */}
      <video className="sign-video" src={src} poster={poster} aria-label={label} controls playsInline
        preload="none" onError={() => setFailed(true)} onPlay={() => setFailed(false)} />
    </div>
    {failed && <p className="video-error" role="alert">Không phát được video. Vui lòng thử lại.</p>}
  </>;
}
