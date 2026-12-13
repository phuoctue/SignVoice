'use client';
import {createContext, useContext, useEffect, useRef} from 'react';
import type {AccountRealtimeEvent, createAccountRealtime} from './realtime-connection';

export const RealtimeContext = createContext<ReturnType<typeof createAccountRealtime> | null>(null);

/** Signals invalidate authenticated reads; focus/polling also repairs missed events and unavailable streams. */
export function useRealtime(onChange: (event: AccountRealtimeEvent) => void) {
  const channel = useContext(RealtimeContext);
  const callback = useRef(onChange);
  useEffect(() => {callback.current = onChange;}, [onChange]);
  useEffect(() => channel?.subscribe(event => callback.current(event)), [channel]);
}
