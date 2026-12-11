"use client";

import { useLocale } from "next-intl";
import { useCallback, useState, useEffect } from "react";
import { useRouter } from "../../../../../lib/i18n/app-navigation";
import { canTeach } from "../../../../../lib/teacher-workspace";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { Presentation } from "../../../../../components/presentation";
import { Button } from "../../../../../components/ui-app/button";
import { collectionHref } from "../../../../../lib/app-routes";
import { localePath } from "../../../../../lib/i18n/types";
import { useT } from "../../../../../lib/i18n/client";
import { readOwnerPresentation } from "../../../../../lib/owner-presentation-data";
import { useLearningPage } from "../use-learning-page";
import { LearningError } from "../learn-controls";
import { ModalDialog } from "../library-controls";
import { decodeCollection } from "./collection-data";
import { CollectionShare } from "./collection-share";

export function CollectionPresentation({ id }: { id: string }) {
  const locale = useLocale();
  const t = useT("appDictionary");
  const { request, permissions } = useAppAccount();
  const router = useRouter();
  const teacher = canTeach(permissions);
  useEffect(() => { if (teacher) router.replace(`/app/giao-vien/chuan-bi?collection=${id}`); }, [teacher, router, id]);
  const [sharing, setSharing] = useState(false);
  const { data, busy, failed, reload } = useLearningPage(`/api/v1/sign-collections/${id}?page=1`, decodeCollection);
  const loadPage = useCallback((_page: number, signal: AbortSignal) => readOwnerPresentation(id, request, signal), [id, request]);
  const backHref = localePath(collectionHref(id), locale);
  if (teacher) return <p role="status">{t("loadingCollectionsStatus")}</p>;
  return <>
    <Presentation source={{ kind: "owner", id }} backHref={backHref} href={`${collectionHref(id)}?present=1`}
      loadPage={loadPage} ownerSharing={{ shareCode: data?.collection.shareCode, open: () => setSharing(true) }} />
    {sharing && data && <CollectionShare collection={data.collection} close={() => { setSharing(false); reload(); }} />}
    {sharing && !data && <ModalDialog open ariaLabel={t("shareDialogTitle")} canClose onClose={() => setSharing(false)}
      panelClassName="learn-goal-form collection-editor">
      <h2>{t("shareDialogTitle")}</h2>
      {busy && <p role="status">{t("loadingCollectionsStatus")}</p>}
      {failed && <LearningError message={t("collectionsLoadFailed")} retry={reload} />}
      <Button variant="ghost" onClick={() => setSharing(false)}>{t("close")}</Button>
    </ModalDialog>}
  </>;
}
