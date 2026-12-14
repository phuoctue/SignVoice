"use client";

import {useEffect, useMemo, useRef, useState, type RefObject} from 'react';
import {computeVideoMaskRect, type VideoMaskRect} from '../app/(app)/app/tu-dien/study-model';
import {presentationMaskRects, type CaptionRegion} from '../lib/presentation-captions';
import type {PresentationWord} from '../lib/presentation-data';
import {useT} from '../lib/i18n/client';
import './presentation-caption.css';

export function PresentationCaptionMask({video, item, override}: {item: PresentationWord; override?: CaptionRegion; video: RefObject<HTMLVideoElement | null>}) {
  const region = override ?? item.captionRegion ?? 'unknown';
  const boxes = useMemo(() => presentationMaskRects(item.videoPath, item.captionRegion ?? 'unknown', override), [item.videoPath, item.captionRegion, override]);
  const [rects, setRects] = useState<(VideoMaskRect | null)[]>([]);
  useEffect(() => {
    const element = video.current;
    if (!element || !boxes) {setRects([]); return;}
    const update = () => setRects(element.videoWidth && element.videoHeight ? boxes.map(box => computeVideoMaskRect(
      {left: element.offsetLeft, top: element.offsetTop, width: element.clientWidth, height: element.clientHeight},
      {width: element.videoWidth, height: element.videoHeight}, box,
    )) : []);
    const observer = new ResizeObserver(update);
    observer.observe(element);
    for (const event of ['loadedmetadata', 'resize', 'emptied']) element.addEventListener(event, update);
    update();
    return () => {observer.disconnect(); for (const event of ['loadedmetadata', 'resize', 'emptied']) element.removeEventListener(event, update);};
  }, [video, boxes]);
  return boxes ? rects.map((rect, index) => rect && <span key={`${boxes[index].x}:${boxes[index].y}`} className="present-caption-mask" data-testid="present-answer-mask" data-caption-region={region} aria-hidden="true"
    style={{left: rect.left, top: rect.top, width: rect.width, height: rect.height, backgroundColor: boxes[index].color}} />) : null;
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
