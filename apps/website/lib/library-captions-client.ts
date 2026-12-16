'use client';

import {useEffect, useState} from 'react';
import type {CompactCaptionIndex} from './presentation-captions';

let cachedIndex: CompactCaptionIndex | null | undefined;
let inflight: Promise<CompactCaptionIndex | null> | null = null;

function isCompactCaptionIndex(value: unknown): value is CompactCaptionIndex {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.s === 'number' && Number.isFinite(candidate.s) && candidate.s > 0
    && Boolean(candidate.c) && typeof candidate.c === 'object' && !Array.isArray(candidate.c);
}

export function loadLibraryCaptions(): Promise<CompactCaptionIndex | null> {
  if (cachedIndex !== undefined) return Promise.resolve(cachedIndex);
  if (!inflight) {
    inflight = fetch('/library-captions.json', {credentials: 'same-origin'})
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        cachedIndex = isCompactCaptionIndex(data) ? data : null;
        return cachedIndex;
      })
      .catch(() => {
        // Fail closed on network/parse error: hidden clips stay withheld until verified.
        inflight = null;
        return null;
      });
  }
  return inflight;
}

export function useLibraryCaptions(enabled: boolean): {index: CompactCaptionIndex | null; loading: boolean} {
  const [state, setState] = useState<{index: CompactCaptionIndex | null; loading: boolean}>(() =>
    cachedIndex !== undefined ? {index: cachedIndex, loading: false} : {index: null, loading: enabled},
  );
  useEffect(() => {
    if (!enabled) return;
    if (cachedIndex !== undefined) {
      setState(current => current.index === cachedIndex && !current.loading ? current : {index: cachedIndex ?? null, loading: false});
      return;
    }
    let active = true;
    setState(current => current.loading ? current : {index: null, loading: true});
    void loadLibraryCaptions().then(index => {
      if (active) setState({index, loading: false});
    });
    return () => {active = false;};
  }, [enabled]);
  return state;
}
