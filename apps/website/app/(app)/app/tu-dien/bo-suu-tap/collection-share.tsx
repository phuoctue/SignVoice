"use client";

import { Copy, Link2, Share2 } from "lucide-react";
import { useLocale } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { Button } from "../../../../../components/ui-app/button";
import { record } from "../../../../../lib/auth-session";
import { useT } from "../../../../../lib/i18n/client";
import { localePath } from "../../../../../lib/i18n/types";
import { notify } from "../../../../../lib/notify";
import { ModalDialog } from "../library-controls";
import { decodeCollection, type decodeCollectionMetadata, decodeCollectionSharing, publicCollectionHref } from "./collection-data";
import {CollectionPermissionSwitches} from '../../../../../components/collection-permissions';

type Collection = NonNullable<ReturnType<typeof decodeCollectionMetadata>>;

export function CollectionShare({ collection, close }: { collection: Collection; close: () => void }) {
  const locale = useLocale();
  const t = useT("appDictionary");
  const tc = useT('teacher');
  const { request } = useAppAccount();
  const [settings, setSettings] = useState(collection);
  const baseline = useRef(collection);
  const [pending, setPending] = useState(true);
  const [ready, setReady] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const action = useRef<AbortController>(null);
  const blocked = settings.moderation === "BLOCKED";
  const restricted = blocked || settings.moderation === "HIDDEN";
  const canShare = ready && settings.libraryCount > 0 && !blocked && !settings.origin;
  const code = settings.shareCode;
  useEffect(() => () => action.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    setReady(false); setPending(true);
    void request(`/api/v1/sign-collections/${collection.id}?page=1`, decodeCollection, {signal: controller.signal})
      .then(next => {if (!controller.signal.aborted) {baseline.current = next.collection; setSettings(next.collection); setReady(true);}})
      .catch(() => {if (!controller.signal.aborted) setError(t('shareUpdateFailed'));})
      .finally(() => {if (!controller.signal.aborted) setPending(false);});
    return () => controller.abort();
  }, [collection.id, request, t]);

  async function savePermissions(controller: AbortController) {
    const fresh = (await request(`/api/v1/sign-collections/${collection.id}?page=1`, decodeCollection, {signal: controller.signal})).collection;
    const fields = ['allowSaveForLearning', 'allowTeaching'] as const;
    if (fields.some(field => fresh[field] !== baseline.current[field])) {
      baseline.current = fresh; setSettings(fresh); setConfirm(false);
      throw new Error('COLLECTION_PERMISSIONS_CHANGED');
    }
    const changes: Partial<Pick<Collection, typeof fields[number]>> = {};
    for (const field of fields) if (settings[field] !== baseline.current[field]) changes[field] = settings[field];
    if (Object.keys(changes).length) await request(`/api/v1/collection-teaching/${collection.id}/permissions`, record, {
      method: 'PATCH', body: changes, signal: controller.signal,
    });
    baseline.current = {...fresh, ...changes};
    setSettings(previous => ({...previous, ...baseline.current}));
  }

  async function update(target: "share" | "discovery", enabled: boolean) {
    if (action.current || !ready) return;
    const controller = new AbortController();
    action.current = controller;
    setPending(true);
    setError("");
    try {
      if (enabled) await savePermissions(controller);
      const next = await request(`/api/v1/sign-collections/${collection.id}/${target}`, decodeCollectionSharing, {
        method: "POST", body: { enabled }, signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setSettings((previous) => ({ ...previous, ...next, allowSaveForLearning: previous.allowSaveForLearning, allowTeaching: previous.allowTeaching }));
        setConfirm(false);
      }
    } catch (failure) {
      const code = record(failure)?.code;
      if (!controller.signal.aborted) setError(failure instanceof Error && failure.message === 'COLLECTION_PERMISSIONS_CHANGED' ? tc('permissionsChanged') : code === "COLLECTION_MODERATION_BLOCKED"
        ? t("shareModerationBlockedError")
        : code === "COLLECTION_EMPTY" ? t("shareEmptyError")
        : t("shareUpdateFailed"));
    } finally {
      if (!controller.signal.aborted) { action.current = null; setPending(false); }
    }
  }

  function shareUrl() {
    return `${window.location.origin}${localePath(publicCollectionHref(code ?? ""), locale)}`;
  }

  async function copy(link: boolean) {
    try {
      await navigator.clipboard.writeText(link ? shareUrl() : code ?? "");
      notify.success(link ? t("linkCopied") : t("codeCopied"));
    } catch {
      setError(t("copyFailed"));
    }
  }

  async function share() {
    try {
      await navigator.share({ title: t("webShareTitle"), text: t("webShareText", { name: collection.name }), url: shareUrl() });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setError(t("webShareFailed"));
    }
  }

  const title = confirm ? t("publishDiscoveryTitle") : t("shareDialogTitle");
  return <ModalDialog key={title} open ariaLabel={title} canClose={!pending} dismissOnBackdrop={false}
    panelClassName="learn-goal-form collection-editor collection-share" onClose={confirm ? () => setConfirm(false) : close}>
    <h2>{title}</h2>
    {confirm ? <>
      <p>{t("publishDiscoveryBody")}</p>
      <CollectionPermissionSwitches value={settings} change={next => setSettings(previous => ({...previous, ...next}))} disabled={pending || !ready} />
      {error && <p className="hub-error" role="alert">{error}</p>}
      <div className="learn-dialog-actions">
        <Button variant="ghost" disabled={pending} onClick={() => { setConfirm(false); setError(""); }}>{t("keepPrivate")}</Button>
        <Button disabled={pending} onClick={() => void update("discovery", true)}>{pending ? t("publishing") : t("publishPublic")}</Button>
      </div>
    </> : <>
      <p>{t("shareDialogIntro")}</p>
      {code && !blocked && <p className="collection-visible-code">{t("shareCodeSummary")}<code>{code}</code></p>}
      {code && !blocked && <label className="collection-share-link">{tc('shareLinkLabel')}<input readOnly aria-label={tc('shareLinkLabel')} value={typeof window === 'undefined' ? '' : shareUrl()} onFocus={event => event.currentTarget.select()} /></label>}
      <p>{t("sharePublicWarning")}</p>
      <CollectionPermissionSwitches value={settings} change={next => setSettings(previous => ({...previous, ...next}))} disabled={pending || !ready} />
      {code && <Button variant="outline" disabled={pending || !ready} onClick={() => {
        if (action.current) return;
        const controller = new AbortController(); action.current = controller; setPending(true); setError('');
        void savePermissions(controller)
          .then(() => {if (!controller.signal.aborted) notify.success(tc('permissionsSaved'));})
          .catch(failure => {if (!controller.signal.aborted) setError(failure instanceof Error && failure.message === 'COLLECTION_PERMISSIONS_CHANGED' ? tc('permissionsChanged') : t('shareUpdateFailed'));})
          .finally(() => {if (!controller.signal.aborted) {action.current = null; setPending(false);}});
      }}>{tc('savePermissions')}</Button>}
      {blocked && <p id="collection-share-blocked" className="hub-error">{t("shareBlockedWarning")}</p>}
      {collection.libraryCount === 0 && <p id="collection-share-empty">{t("shareEmptyWarning")}</p>}
      <div className="collection-panel-actions">
        {code ? <>
          {typeof navigator !== "undefined" && typeof navigator.share === "function" && <Button disabled={pending || !canShare} onClick={() => void share()}>
            <Share2 aria-hidden="true" />{t("shareViaApp")}
          </Button>}
          <Button variant="outline" disabled={pending || !canShare} onClick={() => void copy(true)}><Link2 aria-hidden="true" />{t("copyLink")}</Button>
          <Button variant="outline" disabled={pending || !canShare} onClick={() => void copy(false)}><Copy aria-hidden="true" />{t("copyCode")}</Button>
          <Button variant="outline" className="collection-danger" disabled={pending} onClick={() => void update("share", false)}>{t("disableShareCode")}</Button>
        </> : <Button disabled={pending || !canShare} aria-describedby={blocked ? "collection-share-blocked" : collection.libraryCount === 0 ? "collection-share-empty" : undefined} onClick={() => void update("share", true)}><Share2 aria-hidden="true" />{t("enableSharing")}</Button>}
      </div>
      <div className="collection-share-setting">
        <label htmlFor="collection-discoverable">{t("discoverableSwitchLabel")}</label>
        <input id="collection-discoverable" type="checkbox" role="switch" checked={settings.discovery} aria-checked={settings.discovery}
          aria-describedby="collection-discoverable-hint" disabled={pending || !ready || ((!canShare || restricted) && !settings.discovery)}
          onChange={(event) => {
            if (event.currentTarget.checked) { setError(""); setConfirm(true); }
            else void update("discovery", false);
          }} />
        <p id="collection-discoverable-hint">{t("discoverableSwitchHint")}</p>
      </div>
      {pending && <p role="status">{t("updatingStatus")}</p>}
      {error && <p className="hub-error" role="alert">{error}</p>}
      <div className="learn-dialog-actions"><Button variant="ghost" onClick={close} disabled={pending}>{t("close")}</Button></div>
    </>}
  </ModalDialog>;
}
