"use client";

import dynamic from "next/dynamic";
import { useLocale } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { decodeTeachingLesson } from "../lib/collection-teaching";
import { localePath } from "../lib/i18n/types";
import { readOwnerPresentation, type TeachingLessonMeta } from "../lib/owner-presentation-data";
import { decodeCaptionChoices, encodeCaptionChoices } from "../lib/presentation-captions";
import { refreshPresentation, type PresentationLoader } from "../lib/presentation-data";
import { useRealtime } from "../lib/realtime";
import { selectLessonWords, teacherLessonView } from "../lib/teacher-workspace";
import { quizOrder } from "../lib/teaching-quiz";
import { useAppAccount } from "./app-session-guard";
import { Presentation } from "./presentation";

const TeacherCollectionPicker = dynamic(
  () => import("./teacher-workspace").then((module) => module.TeacherCollectionPicker),
  { ssr: false },
);

const CollectionShare = dynamic(
  () => import("../app/(app)/app/tu-dien/bo-suu-tap/collection-share").then((module) => module.CollectionShare),
  { ssr: false },
);

export function TeacherLesson({ presenting = true }: { presenting?: boolean }) {
  const query = useSearchParams();
  const id = query.get("collection");
  if (teacherLessonView(id, presenting) !== "lesson" || !id) return <TeacherCollectionPicker presenting={presenting} />;
  return <PresentLesson key={id} id={id} />;
}

function PresentLesson({ id }: { id: string }) {
  const locale = useLocale();
  const query = useSearchParams();
  const { request, id: accountId } = useAppAccount();
  const [collection, setCollection] = useState<TeachingLessonMeta>();
  const [sharing, setSharing] = useState(false);
  const shareRefresh = useRef<AbortController | null>(null);
  useEffect(() => () => shareRefresh.current?.abort(), []);
  useEffect(() => {
    void id;
    void request;
    void accountId;
    shareRefresh.current?.abort();
    setCollection(undefined);
    setSharing(false);
  }, [id, request, accountId]);
  useRealtime((event) => {
    if (event !== "collection-teaching" && event !== "refetch") return;
    const force = event === "collection-teaching";
    void refreshPresentation({ kind: "owner", id }, { force, passive: !force });
  });
  const selection = query.get("signs")?.split(",");
  const selectedKey = selection?.join(",");
  const orderSeed = query.get("order") ?? "";
  const loadPage: PresentationLoader = useCallback(async (_page, signal) => {
    shareRefresh.current?.abort();
    const result = await readOwnerPresentation(id, request, signal, true);
    if (signal.aborted) return { problem: "failed" };
    if (!result.data) {
      if (result.problem === "gone") setCollection(undefined);
      return result;
    }
    setCollection(result.teaching);
    if (result.data.items.length) try {
      const key = `signvoice:teacher:last-session:${accountId}`;
      const session = JSON.stringify({ id, at: Date.now() });
      localStorage.setItem(key, session);
      localStorage.setItem(`${key}:${id}`, session);
    } catch { /* Teaching remains available with device history disabled. */ }
    const items = selectLessonWords(result.data.items.map((item, index) => ({ ...item, studentPosition: index + 1 })), selectedKey?.split(","));
    return { data: { ...result.data, items: orderSeed ? quizOrder(items, orderSeed) : items, quizPool: result.data.items, total: items.length } };
  }, [id, request, selectedKey, accountId, orderSeed]);
  const reloadShare = useCallback(() => {
    shareRefresh.current?.abort();
    const controller = new AbortController();
    shareRefresh.current = controller;
    void request(`/api/v1/collection-teaching/${id}/lesson?page=1`, decodeTeachingLesson, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setCollection({ collection: data.collection, attribution: data.attribution, readOnly: data.readOnly, shareCode: data.shareCode });
      })
      .catch(() => { /* Sharing state refreshes again on the next lesson reload. */ });
  }, [id, request]);
  return <>
    <Presentation source={{ kind: "owner", id }} teacher quiz={query.get("mode") === "quiz"} shareStudents={query.get("share") === "1"}
      liveRequest={request} loadPage={loadPage} backHref={localePath(`/app/giao-vien/chuan-bi?collection=${id}&masks=${encodeURIComponent(encodeCaptionChoices(decodeCaptionChoices(query.get("masks"))))}`, locale)} href={`/app/giao-vien/trinh-chieu?${query}`}
      ownerSharing={{ shareCode: collection?.shareCode, open: () => { if (!collection?.readOnly) setSharing(true); } }} />
    {sharing && collection && !collection.readOnly && <CollectionShare collection={collection.collection} close={() => { setSharing(false); reloadShare(); }} />}
  </>;
}
