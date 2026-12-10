"use client";

import { Check, ImagePlus, X } from "lucide-react";
import { useLocale } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { Button } from "../../../../../components/ui-app/button";
import { record } from "../../../../../lib/auth-session";
import { useT } from "../../../../../lib/i18n/client";
import { notify } from "../../../../../lib/notify";
import { ModalDialog } from "../library-controls";
import {
  type PersonalWordFormInput,
  type PersonalWordRecord,
  validatePersonalWord,
} from "./collection-data";
import { CollectionPhoto, resizeAvatar } from "./collection-editor";

async function pickPersonalPhoto(file: File): Promise<string | undefined> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 12 * 1024 * 1024) {
    return;
  }
  const resized = await resizeAvatar(file, 1280);
  if (resized && resized.length <= 1_500_000) return resized;
  const fallback = await resizeAvatar(file, 800);
  return fallback && fallback.length <= 1_500_000 ? fallback : undefined;
}

export function PersonalWordEditor({
  collectionId,
  word,
  close,
  saved,
}: {
  collectionId: string;
  word?: PersonalWordRecord;
  close: () => void;
  saved: () => void;
}) {
  const locale = useLocale();
  const t = useT("appDictionary");
  const { request } = useAppAccount();
  const initial: PersonalWordFormInput = {
    word: word?.word ?? "",
    definition: word?.definition ?? "",
    usageExample: word?.usageExample ?? "",
    notes: word?.notes ?? "",
    imageUrl: word?.imageUrl ?? "",
    videoUrl: word?.videoUrl ?? "",
  };
  const [fields, setFields] = useState<PersonalWordFormInput>(initial);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof PersonalWordFormInput, string>>>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const action = useRef<AbortController>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const idPrefix = useId();

  useEffect(() => () => action.current?.abort(), []);

  const dirty =
    fields.word !== initial.word ||
    fields.definition !== initial.definition ||
    fields.usageExample !== initial.usageExample ||
    fields.notes !== initial.notes ||
    fields.imageUrl !== initial.imageUrl ||
    fields.videoUrl !== initial.videoUrl;

  const busy = saving || picking;

  function update<K extends keyof PersonalWordFormInput>(key: K, value: PersonalWordFormInput[K]) {
    setFields((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    }
    if (error) setError("");
  }

  function requestClose() {
    if (busy) return;
    if (dirty) {
      setConfirmDiscard(true);
      return;
    }
    close();
  }

  async function handleImagePick(file: File) {
    if (busy) return;
    setPicking(true);
    setError("");
    try {
      const dataUrl = await pickPersonalPhoto(file);
      if (!dataUrl) {
        setError(t("personalPhotoSizeError"));
        return;
      }
      update("imageUrl", dataUrl);
    } catch {
      setError(t("personalPhotoPickFailed"));
    } finally {
      setPicking(false);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || action.current) return;
    const validated = validatePersonalWord(fields, locale);
    if (Object.keys(validated.errors).length > 0 || !validated.body) {
      setFieldErrors(validated.errors);
      return;
    }
    const controller = new AbortController();
    action.current = controller;
    setSaving(true);
    setError("");
    setFieldErrors({});
    try {
      const endpoint: `/api/v1/${string}` = word
        ? `/api/v1/sign-collections/${collectionId}/personal-words/${word.id}`
        : `/api/v1/sign-collections/${collectionId}/personal-words`;
      await request(endpoint, record, {
        method: word ? "PATCH" : "POST",
        body: validated.body,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        notify.success(word ? t("personalWordUpdatedToast") : t("personalWordCreatedToast"));
        saved();
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        const errCode = record(failure)?.code;
        const msg =
          errCode === "COLLECTION_WORD_LIMIT"
            ? t("personalWordLimitCreateError")
            : errCode === "PERSONAL_WORD_NOT_FOUND"
              ? t("personalWordNotFoundError")
              : t("personalWordSaveFailed");
        setError(msg);
      }
    } finally {
      if (!controller.signal.aborted) {
        action.current = null;
        setSaving(false);
      }
    }
  }

  const title = word ? t("editPersonalWord") : t("createPersonalWordTitle");

  return (
    <ModalDialog
      open
      onClose={requestClose}
      canClose={!busy}
      dismissOnBackdrop={false}
      ariaLabel={confirmDiscard ? t("discardChangesTitle") : title}
      testId="personal-word-editor"
      panelClassName="learn-goal-form collection-editor collection-personal-editor"
    >
      {confirmDiscard ? (
        <div data-testid="personal-word-discard-confirm">
          <h2>{t("discardChangesTitle")}</h2>
          <p>{t("discardChangesBody")}</p>
          <div className="learn-dialog-actions">
            <Button variant="ghost" type="button" onClick={() => setConfirmDiscard(false)}>
              {t("keepWriting")}
            </Button>
            <Button type="button" data-testid="personal-word-discard-accept" onClick={close}>
              {t("discardChangesAction")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="collection-dialog-head collection-dialog-head-leading">
            <Button
              variant="ghost"
              size="icon"
              type="button"
              className="collection-dialog-close"
              aria-label={t("close")}
              title={t("close")}
              disabled={busy}
              onClick={requestClose}
            >
              <X size={20} aria-hidden="true" />
            </Button>
            <h2>{title}</h2>
          </div>
          <p>{t("personalEditorIntro")}</p>
          <form onSubmit={(event) => void handleSubmit(event)} noValidate>
            <label htmlFor={`${idPrefix}-word`} className="collection-outlined-field">
              <span className="collection-field-label">{t("personalWordLabel")}</span>
              <input
                id={`${idPrefix}-word`}
                placeholder={t("personalWordPlaceholder")}
                maxLength={100}
                value={fields.word}
                readOnly={busy}
                data-testid="personal-word-input-word"
                onChange={(event) => update("word", event.currentTarget.value)}
              />
              <span className="collection-field-count" aria-hidden="true">
                {fields.word.length}/100
              </span>
            </label>
            {fieldErrors.word && (
              <p className="collection-field-error" role="alert" data-testid="personal-word-error-word">
                {fieldErrors.word}
              </p>
            )}

            <label htmlFor={`${idPrefix}-definition`} className="collection-outlined-field">
              <span className="collection-field-label">{t("personalDefinitionLabel")}</span>
              <textarea
                id={`${idPrefix}-definition`}
                rows={3}
                maxLength={2000}
                value={fields.definition}
                readOnly={busy}
                data-testid="personal-word-input-definition"
                onChange={(event) => update("definition", event.currentTarget.value)}
              />
              <span className="collection-field-count" aria-hidden="true">
                {fields.definition.length}/2000
              </span>
            </label>
            {fieldErrors.definition && (
              <p className="collection-field-error" role="alert" data-testid="personal-word-error-definition">
                {fieldErrors.definition}
              </p>
            )}

            <div className="collection-personal-photo">
              {fields.imageUrl && (
                <>
                  <CollectionPhoto avatar={fields.imageUrl} label={t("signPhotoAlt", { word: fields.word || t("personalPhotoFallbackWord") })} />
                  <Button
                    variant="ghost"
                    type="button"
                    className="hub-text-button"
                    disabled={busy}
                    onClick={() => update("imageUrl", "")}
                  >
                    <X size={16} aria-hidden="true" />
                    {t("removePhoto")}
                  </Button>
                </>
              )}
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={busy}
                hidden
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (file) void handleImagePick(file);
                }}
              />
              <Button
                variant="outline"
                type="button"
                disabled={busy}
                onClick={() => fileInput.current?.click()}
              >
                <ImagePlus size={18} aria-hidden="true" />
                {picking ? t("pickingPhoto") : fields.imageUrl ? t("changePhoto") : t("addSignPhoto")}
              </Button>
            </div>

            <label htmlFor={`${idPrefix}-example`} className="collection-outlined-field">
              <span className="collection-field-label">{t("personalExampleLabel")}</span>
              <textarea
                id={`${idPrefix}-example`}
                rows={2}
                maxLength={1000}
                value={fields.usageExample}
                readOnly={busy}
                data-testid="personal-word-input-example"
                onChange={(event) => update("usageExample", event.currentTarget.value)}
              />
              <span className="collection-field-count" aria-hidden="true">
                {fields.usageExample.length}/1000
              </span>
            </label>
            {fieldErrors.usageExample && (
              <p className="collection-field-error" role="alert">
                {fieldErrors.usageExample}
              </p>
            )}

            <label htmlFor={`${idPrefix}-video`} className="collection-outlined-field">
              <span className="collection-field-label">{t("personalVideoLabel")}</span>
              <input
                id={`${idPrefix}-video`}
                type="url"
                maxLength={2000}
                placeholder="https://..."
                value={fields.videoUrl}
                readOnly={busy}
                data-testid="personal-word-input-video"
                onChange={(event) => update("videoUrl", event.currentTarget.value)}
              />
              <span className="collection-field-count" aria-hidden="true">
                {fields.videoUrl.length}/2000
              </span>
            </label>
            {fieldErrors.videoUrl && (
              <p className="collection-field-error" role="alert" data-testid="personal-word-error-video">
                {fieldErrors.videoUrl}
              </p>
            )}

            <label htmlFor={`${idPrefix}-notes`} className="collection-outlined-field">
              <span className="collection-field-label">{t("personalNotesLabel")}</span>
              <textarea
                id={`${idPrefix}-notes`}
                rows={3}
                maxLength={2000}
                value={fields.notes}
                readOnly={busy}
                data-testid="personal-word-input-notes"
                onChange={(event) => update("notes", event.currentTarget.value)}
              />
              <span className="collection-field-count" aria-hidden="true">
                {fields.notes.length}/2000
              </span>
            </label>
            {fieldErrors.notes && (
              <p className="collection-field-error" role="alert">
                {fieldErrors.notes}
              </p>
            )}

            {error && (
              <p className="hub-error" role="alert" data-testid="personal-word-error">
                {error}
              </p>
            )}

            <Button type="submit" className="collection-dialog-submit" disabled={busy} data-testid="personal-word-save">
              <Check size={18} aria-hidden="true" />
              {saving ? t("savingShort") : t("saveWord")}
            </Button>
          </form>
        </>
      )}
    </ModalDialog>
  );
}
