"use client";

import {useEffect, useRef, useState, type RefObject} from 'react';
import {computeVideoMaskRect, type VideoMaskRect} from '../app/(app)/app/tu-dien/study-model';
import {captionBox, type CaptionRegion} from '../lib/presentation-captions';
import type {PresentationWord} from '../lib/presentation-data';
import {useT} from '../lib/i18n/client';
import './presentation-caption.css';

export function PresentationCaptionMask({video, region}: {video: RefObject<HTMLVideoElement | null>; region: CaptionRegion}) {
  const box = captionBox(region);
  const [rect, setRect] = useState<VideoMaskRect | null>(null);
  useEffect(() => {
    const element = video.current;
    if (!element || !box) {setRect(null); return;}
    const update = () => setRect(element.videoWidth && element.videoHeight ? computeVideoMaskRect(
      {left: element.offsetLeft, top: element.offsetTop, width: element.clientWidth, height: element.clientHeight},
      {width: element.videoWidth, height: element.videoHeight}, box,
    ) : null);
    const observer = new ResizeObserver(update);
    observer.observe(element);
    for (const event of ['loadedmetadata', 'resize', 'emptied']) element.addEventListener(event, update);
    update();
    return () => {observer.disconnect(); for (const event of ['loadedmetadata', 'resize', 'emptied']) element.removeEventListener(event, update);};
  }, [video, box]);
  return box && rect ? <span className="present-caption-mask" data-testid="present-answer-mask" data-caption-region={region} aria-hidden="true"
    style={{left: rect.left, top: rect.top, width: rect.width, height: rect.height, backgroundColor: box.color}} /> : null;
}

export function PresentationCaptionPreview({item, region}: {item: PresentationWord; region: CaptionRegion}) {
  const video = useRef<HTMLVideoElement>(null);
  const t = useT('appDictionary');
  return <figure className="teacher-caption-preview">
    <figcaption>{t('captionPreview')}</figcaption>
    <div className="teacher-caption-frame">
      {/* Silent VSL preview; the adjacent word supplies the text equivalent. */}
      <video ref={video} src={item.videoPath} controls controlsList="nofullscreen nodownload noremoteplayback" disablePictureInPicture muted playsInline preload="metadata" aria-label={t('captionPreviewVideo', {word: item.word})} />
      <PresentationCaptionMask video={video} region={region} />
    </div>
  </figure>;
}
