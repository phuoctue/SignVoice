"use client";

import { useEffect, useState } from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { useOnlineRetry } from "../../../../lib/use-online-retry";

export function useLearningPage<T>(path: `/api/v1/${string}`, decode: (value: unknown) => T | undefined) {
  const { request } = useAppAccount();
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ path: string; revision: number; data?: T; loadedAt?: Date; failed?: true }>();
  useEffect(() => {
    const controller = new AbortController();
    void request(path, decode, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ path, revision, data, loadedAt: new Date() });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ path, revision, failed: true });
      });
    return () => controller.abort();
  }, [path, decode, request, revision]);
  const current = result?.path === path ? result : undefined;
  useOnlineRetry(current?.revision === revision && current.failed === true, () => setRevision(value => value + 1));
  return {
    data: current?.data, loadedAt: current?.loadedAt, failed: current?.revision === revision && current.failed === true,
    busy: current?.revision !== revision, reload: () => setRevision((value) => value + 1),
  };
}
