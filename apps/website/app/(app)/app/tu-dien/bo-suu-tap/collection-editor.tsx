"use client";

import { ImagePlus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { useT } from "../../../../../lib/i18n/client";
import { notify } from "../../../../../lib/notify";
import { ModalDialog } from "../library-controls";
import { collectionAvatar, collectionId, type decodeCollectionMetadata, decodeCollections } from "./collection-data";

export function CollectionPhoto({ avatar, thumbnail, label }: { avatar?: string; thumbnail?: string; label?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [painted, setPainted] = useState<string>();
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    if (!avatar) return;
    let active = true;
    const [header, base64] = avatar.split(",");
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    // The proxy allows self-hosted image URLs only. Decode the validated inline raster off-DOM.
    void createImageBitmap(new Blob([bytes], { type: header.slice(5, -7) })).then((image) => {
      const element = canvas.current;
      const context = element?.getContext("2d");
      try {
        if (!active || !element || !context) return;
        const scale = Math.min(128 / image.width, 128 / image.height);
        const width = image.width * scale;
        const height = image.height * scale;
        context.clearRect(0, 0, 128, 128);
        context.drawImage(image, (128 - width) / 2, (128 - height) / 2, width, height);
        setPainted(avatar);
      } finally {
        image.close();
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [avatar]);
  const showAvatar = Boolean(avatar && painted === avatar);
  return <span className="collection-photo" role="img" aria-label={label} aria-hidden={label ? undefined : true}>
    {avatar && <canvas ref={canvas} width={128} height={128} hidden={!showAvatar} />}
    {!showAvatar && (thumbnail && !unavailable
      // biome-ignore lint/performance/noImgElement: Managed photos are served by Express.
      ? <img src={thumbnail} alt="" width={64} height={72} loading="lazy" onError={() => setUnavailable(true)} />
      : <MaterialIcon name="sign_language" className="size-8" />)}
  </span>;
}

export async function resizeAvatar(file: File, maxDimension = 128) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 12 * 1024 * 1024) return;
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxDimension / image.width, maxDimension / image.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const raster = canvas.toDataURL("image/jpeg", 0.8);
    const base64 = raster.slice(raster.indexOf(",") + 1).replace(/=+$/, "");
    return maxDimension === 128 ? collectionAvatar(raster)
      : Math.floor(base64.length * 3 / 4) <= 512 * 1024 ? raster : undefined;
  } finally {
    image.close();
  }
}

export function CollectionEditor({ close, saved, collection }: {
  close: () => void; saved: (id: string) => void; collection?: NonNullable<ReturnType<typeof decodeCollectionMetadata>>;
}) {
  const t = useT("appDictionary");
  const { request } = useAppAccount();
  const [name, setName] = useState(collection?.name ?? "");
  const [description, setDescription] = useState(collection?.description ?? "");
  const [avatar, setAvatar] = useState(collection?.avatar);
  const [avatarChanged, setAvatarChanged] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const action = useRef<AbortController>(null);
  const uncertainNames = useRef(new Set<string>());
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => action.current?.abort(), []);

  async function run(operation: (signal: AbortSignal) => Promise<void>, message: string) {
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setBusy(true);
    setError("");
    try {
      await operation(controller.signal);
    } catch {
      if (!controller.signal.aborted) {
        setError(message);
        notify.error(message);
      }
    } finally {
      if (!controller.signal.aborted) {
        action.current = null;
        setBusy(false);
      }
    }
  }

  function save() {
    if (!name.trim()) {
      setError(t("collectionNameRequired"));
      return;
    }
    void run(async (signal) => {
      const body = { name: name.trim(), description: description.trim(), ...(avatarChanged || !collection ? { avatarImage: avatar ?? "" } : {}) };
      if (collection) {
        const id = await request(`/api/v1/sign-collections/${collection.id}`, collectionId, { method: "PATCH", body, signal });
        if (!signal.aborted) saved(id);
        return;
      }
      if (uncertainNames.current.has(body.name)) {
        const candidates = await request(
          `/api/v1/sign-collections?page=1&search=${encodeURIComponent(body.name)}`, decodeCollections, { signal },
        );
        if (signal.aborted) return;
        if (candidates.items.some((row) => row.name === body.name) || candidates.pages > 1) {
          setError(t("collectionNameMaybeSaved"));
          return;
        }
      }
      uncertainNames.current.add(body.name);
      const id = await request("/api/v1/sign-collections", collectionId, { method: "POST", body, signal });
      uncertainNames.current.delete(body.name);
      if (!signal.aborted) saved(id);
    }, collection ? t("collectionSaveFailed") : t("collectionCreateUnconfirmed"));
  }

  const title = collection ? t("editCollectionTitle") : t("createCollection");
  return <ModalDialog open onClose={close} canClose={!busy} dismissOnBackdrop={false}
    ariaLabel={title} panelClassName="learn-goal-form collection-editor">
    <h2>{title}</h2>
    <form onSubmit={(event) => { event.preventDefault(); save(); }}>
      <CollectionPhoto avatar={avatar} />
      <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void run(async (signal) => {
            const image = await resizeAvatar(file);
            if (!image) throw new Error("Invalid avatar");
            if (!signal.aborted) { setAvatar(image); setAvatarChanged(true); }
          }, t("collectionAvatarError"));
        }} />
      <Button variant="outline" type="button" disabled={busy} onClick={() => fileInput.current?.click()}>
        <ImagePlus aria-hidden="true" />{avatar ? t("changeAvatar") : t("addAvatar")}
      </Button>
      {avatar && <Button variant="outline" type="button" disabled={busy} onClick={() => { setAvatar(undefined); setAvatarChanged(true); }}>
        <X aria-hidden="true" />{t("removeAvatar")}
      </Button>}
      <label className="collection-outlined-field">
        <span className="collection-field-label">{t("collectionNameLabel")}</span>
        <input placeholder={t("collectionNamePlaceholder")} maxLength={80} value={name} readOnly={busy}
          onChange={(event) => setName(event.currentTarget.value)} />
        <span className="collection-field-count" aria-hidden="true">{name.length}/80</span>
      </label>
      <label className="collection-outlined-field">
        <span className="collection-field-label">{t("collectionDescriptionLabel")}</span>
        <textarea maxLength={500} rows={3} value={description} readOnly={busy}
          onChange={(event) => setDescription(event.currentTarget.value)} />
        <span className="collection-field-count" aria-hidden="true">{description.length}/500</span>
      </label>
      {error && <p className="hub-error" role="alert">{error}</p>}
      <div className="learn-dialog-actions">
        <Button variant="ghost" className="collection-cancel" type="button" disabled={busy} onClick={close}>{t("cancel")}</Button>
        <Button type="submit" disabled={busy}>{busy ? t("processing") : t("saveCollection")}</Button>
      </div>
    </form>
  </ModalDialog>;
}
