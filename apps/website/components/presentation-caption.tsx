"use client";

import {useLayoutEffect, useMemo, useRef, type RefObject} from 'react';
import {computeVideoMaskRect} from '../app/(app)/app/tu-dien/study-model';
import {presentationMaskRects, type CaptionRegion, type CompactCaptionIndex} from '../lib/presentation-captions';
import type {PresentationWord} from '../lib/presentation-data';
import {useT} from '../lib/i18n/client';
import './presentation-caption.css';

export function PresentationCaptionMask({video, item, override, hiddenAnswer = false, captionIndex}: {item: PresentationWord; override?: CaptionRegion; hiddenAnswer?: boolean; captionIndex?: CompactCaptionIndex | null; video: RefObject<HTMLVideoElement | null>}) {
  const region = override ?? item.captionRegion ?? 'unknown';
  const sourceRegion = item.captionRegion ?? 'unknown';
  const boxes = useMemo(() => presentationMaskRects(item.videoPath, sourceRegion, override, hiddenAnswer, captionIndex), [item.videoPath, sourceRegion, override, hiddenAnswer, captionIndex]);
  const masks = useRef<(HTMLSpanElement | null)[]>([]);
  const currentBoxes = useRef(boxes);
  currentBoxes.current = boxes;
  const positionMasks = useRef<() => void>(() => {});
  const hasMasks = Boolean(boxes);
  useLayoutEffect(() => {
    const element = video.current;
    if (!element || !hasMasks) return;
    // ResizeObserver runs before paint; React state can defer this update past that paint.
    const update = () => currentBoxes.current?.forEach((box, index) => {
      const mask = masks.current[index];
      if (!mask) return;
      const rect = computeVideoMaskRect(
        {left: element.offsetLeft, top: element.offsetTop, width: element.clientWidth, height: element.clientHeight},
        {width: element.videoWidth, height: element.videoHeight}, box,
      );
      mask.style.display = rect ? 'block' : 'none';
      if (rect) Object.assign(mask.style, {
        left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
      });
      if (rect && element.videoWidth > 0) mask.dataset.positioned = 'true';
      else delete mask.dataset.positioned;
    });
    positionMasks.current = update;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    for (const event of ['loadedmetadata', 'resize', 'emptied']) element.addEventListener(event, update);
    update();
    return () => {observer.disconnect(); for (const event of ['loadedmetadata', 'resize', 'emptied']) element.removeEventListener(event, update);};
  }, [video, hasMasks]);
  useLayoutEffect(() => {positionMasks.current();});
  return boxes ? boxes.map((box, index) => <span key={`${box.x}:${box.y}`} ref={element => {masks.current[index] = element;}} className="present-caption-mask" data-testid="present-answer-mask" data-caption-region={region} aria-hidden="true"
    style={{backgroundColor: box.color}} />) : null;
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
