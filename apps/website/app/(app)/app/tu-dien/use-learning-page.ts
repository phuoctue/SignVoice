"use client";

import { useEffect, useRef, useState } from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { useOnlineRetry } from "../../../../lib/use-online-retry";

export function useLearningPage<T>(path: `/api/v1/${string}`, decode: (value: unknown) => T | undefined) {
  const { request } = useAppAccount();
  const [revision, setRevision] = useState(0);
  const requestedRevision = useRef(0);
  const reload = () => {
    const next = ++requestedRevision.current;
    setRevision(next);
    return next;
  };
  const [result, setResult] = useState<{ path: string; revision: number; dataRevision: number; data?: T; loadedAt?: Date; failed?: true }>();
  const exposed = useRef(result);
  useEffect(() => {
    const controller = new AbortController();
    void request(path, decode, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted || revision !== requestedRevision.current) return;
        setResult({ path, revision, dataRevision: revision, data, loadedAt: new Date() });
      })
      .catch(() => {
        if (controller.signal.aborted || revision !== requestedRevision.current) return;
        setResult({ path, revision, dataRevision: exposed.current?.path === path ? exposed.current.dataRevision : -1, failed: true });
      });
    return () => controller.abort();
  }, [path, decode, request, revision]);
  // A queued result can be superseded before React renders, even after .then ran.
  if (result?.path === path && result.revision === requestedRevision.current) exposed.current = result;
  const current = exposed.current?.path === path ? exposed.current : undefined;
  useOnlineRetry(current?.revision === revision && current.failed === true, reload);
  return {
    data: current?.data, loadedAt: current?.loadedAt, failed: current?.revision === revision && current.failed === true,
    dataRevision: current?.dataRevision ?? -1,
    busy: current?.revision !== revision, reload,
  };
}
