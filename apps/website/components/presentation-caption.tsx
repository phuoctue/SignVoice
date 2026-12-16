"use client";

import {useLayoutEffect, useMemo, useRef, type RefObject} from 'react';
import {computeVideoMaskRect} from '../app/(app)/app/tu-dien/study-model';
import {presentationMaskRects, type CaptionRegion} from '../lib/presentation-captions';
import type {PresentationWord} from '../lib/presentation-data';
import {useT} from '../lib/i18n/client';
import './presentation-caption.css';

export function PresentationCaptionMask({video, item, override, hiddenAnswer = false}: {item: PresentationWord; override?: CaptionRegion; hiddenAnswer?: boolean; video: RefObject<HTMLVideoElement | null>}) {
  const region = override ?? item.captionRegion ?? 'unknown';
  const boxes = useMemo(() => presentationMaskRects(item.videoPath, item.captionRegion ?? 'unknown', override, hiddenAnswer), [item.videoPath, item.captionRegion, override, hiddenAnswer]);
  const masks = useRef<(HTMLSpanElement | null)[]>([]);
  useLayoutEffect(() => {
    const element = video.current;
    if (!element || !boxes) return;
    // ResizeObserver runs before paint; React state can defer this update past that paint.
    const update = () => boxes.forEach((box, index) => {
      const mask = masks.current[index];
      if (!mask) return;
      const rect = computeVideoMaskRect(
        {left: element.offsetLeft, top: element.offsetTop, width: element.clientWidth, height: element.clientHeight},
        {width: element.videoWidth, height: element.videoHeight}, box,
      );
      mask.style.display = rect ? 'block' : 'none';
      if (rect) Object.assign(mask.style, {
        left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
        backdropFilter: box.blur ? `blur(${Math.max(1, rect.height / box.h / 30)}px)` : 'none',
      });
      if (rect && element.videoWidth > 0) mask.dataset.positioned = 'true';
      else delete mask.dataset.positioned;
    });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    for (const event of ['loadedmetadata', 'resize', 'emptied']) element.addEventListener(event, update);
    update();
    return () => {observer.disconnect(); for (const event of ['loadedmetadata', 'resize', 'emptied']) element.removeEventListener(event, update);};
  }, [video, boxes]);
  return boxes ? boxes.map((box, index) => <span key={`${box.x}:${box.y}`} ref={element => {masks.current[index] = element;}} className="present-caption-mask" data-testid="present-answer-mask" data-caption-region={region} aria-hidden="true"
    style={{backgroundColor: box.blur ? 'transparent' : box.color}} />) : null;
}

export function PresentationCaptionPreview({item, override}: {item: PresentationWord; override?: CaptionRegion}) {
  const video = useRef<HTMLVideoElement>(null);
  const t = useT('appDictionary');
  return <figure className="teacher-caption-preview">
    <figcaption>{t('captionPreview')}</figcaption>
    <div className="teacher-caption-frame">
      {/* Silent VSL preview; the adjacent word supplies the text equivalent. */}
      <video ref={video} src={item.videoPath} controls controlsList="nofullscreen nodownload noremoteplayback" disablePictureInPicture muted playsInline preload="metadata" aria-label={t('captionPreviewVideo', {word: item.word})} />
      <PresentationCaptionMask video={video} item={item} override={override} />
    </div>
  </figure>;
}
