"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "../../../../../lib/i18n/app-navigation";
import { useEffect, useRef, useState } from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { collectionHref } from "../../../../../lib/app-routes";
import { record } from "../../../../../lib/auth-session";
import { useT } from "../../../../../lib/i18n/client";
import { notify } from "../../../../../lib/notify";
import { LearningError, LearningPager } from "../learn-controls";
import { ModalDialog } from "../library-controls";
import { useLearningPage } from "../use-learning-page";
import { decodeAvailablePersonalWords } from "./collection-data";
import { CollectionSearch } from "./collection-detail";
import { CollectionPhoto } from "./collection-editor";
import "./collection-detail.css";

export function CollectionPersonalPicker({ id }: { id: string }) {
  const t = useT("appDictionary");
  const router = useRouter();
  const { request } = useAppAccount();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmLeave, setConfirmLeave] = useState(false);
  const action = useRef<AbortController>(null);

  const api = `/api/v1/sign-collections/${id}` as const;
  const { data, busy, failed, reload } = useLearningPage(
    `${api}/personal-words/available?${new URLSearchParams({ page: String(page), search })}`,
    decodeAvailablePersonalWords,
  );

  useEffect(() => () => action.current?.abort(), []);
  useEffect(() => {
    if (data && page > data.pages) setPage(data.pages);
  }, [data, page]);

  function handleBack() {
    if (saving) return;
    if (selected.size > 0) {
      setConfirmLeave(true);
      return;
    }
    router.replace(collectionHref(id));
  }

  async function save() {
    if (action.current || selected.size === 0) return;
    const controller = new AbortController();
    action.current = controller;
    setSaving(true);
    setError("");
    try {
      await request(`${api}/personal-words/attach`, record, {
        method: "POST",
        body: { wordIds: [...selected] },
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        notify.success(t("personalAttachedToast"));
        router.replace(collectionHref(id));
      }
    } catch (failure) {
      const errCode = record(failure)?.code;
      if (!controller.signal.aborted) {
        setError(
          errCode === "COLLECTION_WORD_LIMIT"
            ? t("collectionWordLimitError")
            : errCode === "PERSONAL_WORD_NOT_FOUND"
              ? t("personalMissingError")
              : t("personalAttachFailed"),
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        action.current = null;
        setSaving(false);
      }
    }
  }

  return (
    <div className="app-learning-hub collection-picker" data-testid="collection-personal-picker" aria-busy={busy || saving}>
      <AppHeaderContent
        title={t("existingPersonalWordsTitle")}
        actions={
          <Button
            variant="ghost"
            className="collection-picker-clear"
            disabled={saving || !selected.size}
            onClick={() => setSelected(new Set())}
          >
            {t("clearSelection")}
          </Button>
        }
      />

      <div className="collection-shared-bar">
        <button
          type="button"
          className="hub-text-button collection-shared-back"
          disabled={saving}
          data-testid="personal-picker-back"
          onClick={handleBack}
        >
          <ArrowLeft size={18} aria-hidden="true" />
          <span>{t("backToCollection")}</span>
        </button>
      </div>

      <p>
        {t("existingPersonalIntro")}
      </p>

      <CollectionSearch
        label={t("searchSignsShort")}
        search={search}
        change={(value) => {
          if (value === search && page === 1) reload();
          setPage(1);
          setSearch(value);
        }}
      />

      {busy && <div className="lib-progress" role="progressbar" aria-label={t("loadingPersonalWordsAria")} />}
      {failed && <LearningError message={t("personalWordsLoadFailed")} retry={reload} />}

      {!busy && !failed && data?.items.length === 0 && (
        <div className="lib-empty" role="status" data-testid="personal-picker-empty">
          <MaterialIcon name="collections_bookmark_outlined" className="size-[58px]" />
          <h3>{search ? t("browseEmptyTitle") : t("noUnassignedPersonalTitle")}</h3>
          <p>
            {search
              ? t("personalSearchEmptyHint")
              : t("noUnassignedPersonalHint")}
          </p>
        </div>
      )}

      {data && data.items.length > 0 && (
        <div className="learn-word-grid" data-testid="personal-picker-items">
          {data.items.map((item) => (
            <article className="learn-word-card" key={item.id}>
              <label className="collection-picker-row">
                <CollectionPhoto />
                <span>
                  <strong>{item.word}</strong>
                </span>
                <input
                  type="checkbox"
                  aria-label={item.word}
                  checked={selected.has(item.id)}
                  disabled={saving || (!selected.has(item.id) && selected.size >= 200)}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setSelected((previous) => {
                      const next = new Set(previous);
                      if (checked) next.add(item.id);
                      else next.delete(item.id);
                      return next;
                    });
                  }}
                />
              </label>
            </article>
          ))}
        </div>
      )}

      {data && (
        <LearningPager page={data.page} pages={data.pages} busy={busy || saving} change={setPage}>
          <p className="hub-pagination-total">
            {t("pagerTotal", { total: data.total, page: data.page, pages: data.pages })}
          </p>
        </LearningPager>
      )}

      {error && (
        <p className="hub-error" role="alert" data-testid="personal-picker-error">
          {error}
        </p>
      )}

      <div className="collection-picker-footer">
        <Button disabled={saving || !selected.size} data-testid="personal-picker-save" onClick={() => void save()}>
          <MaterialIcon name="playlist_add" className="size-5" />
          {saving ? t("addingStatus") : t("addSelectedSigns", { count: selected.size })}
        </Button>
      </div>

      {confirmLeave && (
        <ModalDialog
          open
          onClose={() => setConfirmLeave(false)}
          ariaLabel={t("leaveSelectionTitle")}
          testId="personal-picker-leave-dialog"
          panelClassName="learn-goal-form collection-editor"
        >
          <h2>{t("leaveSelectionTitle")}</h2>
          <p>{t("leaveSelectionBody")}</p>
          <div className="learn-dialog-actions">
            <Button variant="ghost" type="button" onClick={() => setConfirmLeave(false)}>
              {t("keepSelecting")}
            </Button>
            <Button type="button" onClick={() => router.replace(collectionHref(id))}>
              {t("discardSelection")}
            </Button>
          </div>
        </ModalDialog>
      )}
    </div>
  );
}
