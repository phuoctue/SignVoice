"use client";

import {useLayoutEffect, useMemo, useRef, useState, type RefObject} from 'react';
import {computeVideoMaskRect} from '../app/(app)/app/tu-dien/study-model';
import {captionLayoutFromBackground, libraryCaption, measurement, presentationMaskRects, type CaptionRegion} from '../lib/presentation-captions';
import type {PresentationWord} from '../lib/presentation-data';
import {useT} from '../lib/i18n/client';
import './presentation-caption.css';

export function PresentationCaptionMask({video, item, override, hiddenAnswer = false}: {item: PresentationWord; override?: CaptionRegion; hiddenAnswer?: boolean; video: RefObject<HTMLVideoElement | null>}) {
  const region = override ?? item.captionRegion ?? 'unknown';
  const [layout, setLayout] = useState<{path?: string; region: CaptionRegion}>({region: 'unknown'});
  const sourceRegion = item.captionRegion === 'top' || item.captionRegion === 'bottom' ? item.captionRegion : layout.path === item.videoPath ? layout.region : 'unknown';
  const boxes = useMemo(() => presentationMaskRects(item.videoPath, sourceRegion, override, hiddenAnswer), [item.videoPath, sourceRegion, override, hiddenAnswer]);
  useLayoutEffect(() => {
    const element = video.current;
    if (!element || !hiddenAnswer || libraryCaption(item.videoPath) || measurement(item.videoPath) || item.captionRegion === 'top' || item.captionRegion === 'bottom') return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', {willReadFrequently: true});
    const detect = () => {
      if (!context || element.readyState < 2) return;
      try {
        // Sample empty background, away from logo, captions and signing; no media leaves the device.
        context.drawImage(element, 0, element.videoHeight / 2, 1, 1, 0, 0, 1, 1);
        const detected = captionLayoutFromBackground(Array.from(context.getImageData(0, 0, 1, 1).data));
        if (detected !== 'unknown') setLayout(current => current.path === item.videoPath && current.region === detected ? current : {path: item.videoPath, region: detected});
      } catch { /* Unreadable media retains both conservative caption areas. */ }
    };
    for (const event of ['loadeddata', 'timeupdate']) element.addEventListener(event, detect);
    detect();
    return () => {for (const event of ['loadeddata', 'timeupdate']) element.removeEventListener(event, detect);};
  }, [video, item.videoPath, item.captionRegion, hiddenAnswer]);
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
