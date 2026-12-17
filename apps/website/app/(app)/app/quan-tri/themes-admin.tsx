"use client";

import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Edit3,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { APPEARANCE_REFRESH_EVENT } from "../../../../components/theme-provider";
import { ListSkeleton } from "../../../../components/ui-app/list-skeleton";
import { ApiError } from "../../../../lib/app-session";
import { useAdminCopy } from "../../../../lib/i18n/admin-client";
import type { AdminKey } from "../../../../lib/i18n/admin-label";
import { notify } from "../../../../lib/notify";
import {
  auditThemeContrast,
  BUILTIN_PALETTES,
  BUNDLED_ARTWORK_KEYS,
  BUNDLED_MOTIF_KEYS,
  type BundledArtworkKey,
  type ContrastPairId,
  createEmptyThemeDraft,
  currentVietnamSeason,
  decodeAdminThemeList,
  decodeSiteAppearance,
  decodeThemeDto,
  isValidHexColor,
  type SiteAppearanceDto,
  type ThemeDraft,
  type ThemeDto,
  type ThemeKind,
  type ThemeModePalette,
  type ThemeSeason,
  type ThemeValidationErrorCode,
  themeArtworkUrl,
  themeMotifUrl,
  validateThemeDraft,
} from "../../../../lib/themes";
import { AdminAccessDenied, AdminBadge, AdminSection, ModalDialog } from "./admin-ui";
import { type AdminAuth, decodeAdminAuth } from "./quan-tri-data";
import "./quan-tri.css";
import "./themes-admin.css";

const SEASONS: readonly ThemeSeason[] = ["SPRING", "SUMMER", "AUTUMN", "WINTER"];

const PALETTE_FIELDS: readonly { field: keyof ThemeModePalette; labelKey: AdminKey }[] = [
  { field: "primary", labelKey: "themesTokenPrimary" },
  { field: "primaryContrast", labelKey: "themesTokenPrimaryContrast" },
  { field: "accent", labelKey: "themesTokenAccent" },
  { field: "surface", labelKey: "themesTokenSurface" },
  { field: "surfaceAlt", labelKey: "themesTokenSurfaceAlt" },
  { field: "background", labelKey: "themesTokenBackground" },
  { field: "text", labelKey: "themesTokenText" },
  { field: "mutedText", labelKey: "themesTokenMutedText" },
  { field: "border", labelKey: "themesTokenBorder" },
];

const CONTRAST_PAIR_LABELS: Record<ContrastPairId, AdminKey> = {
  textOnBackground: "themesContrastPairTextBg",
  textOnSurface: "themesContrastPairTextSurface",
  textOnSurfaceAlt: "themesContrastPairTextAlt",
  mutedOnBackground: "themesContrastPairMutedBg",
  mutedOnSurface: "themesContrastPairMutedSurface",
  mutedOnSurfaceAlt: "themesContrastPairMutedAlt",
  primaryContrastOnPrimary: "themesContrastPairPrimaryContrast",
  primaryOnSurface: "themesContrastPairPrimarySurface",
  primaryOnBackground: "themesContrastPairPrimaryBg",
  primaryOnSurfaceAlt: "themesContrastPairPrimaryAlt",
  borderOnSurface: "themesContrastPairBorderSurface",
  borderOnBackground: "themesContrastPairBorderBg",
  borderOnSurfaceAlt: "themesContrastPairBorderAlt",
};

const VALIDATION_ERROR_KEYS: Record<ThemeValidationErrorCode, AdminKey> = {
  invalidKey: "themesValInvalidKey",
  nameRequired: "themesValNameRequired",
  nameTooLong: "themesValNameTooLong",
  taglineTooLong: "themesValTaglineTooLong",
  seasonRequired: "themesValSeasonRequired",
  invalidHex: "themesValInvalidHex",
  defaultCannotDisable: "themesValDefaultCannotDisable",
};

function seasonAdminKey(season: ThemeSeason): AdminKey {
  switch (season) {
    case "SPRING":
      return "themesSeasonSpring";
    case "SUMMER":
      return "themesSeasonSummer";
    case "AUTUMN":
      return "themesSeasonAutumn";
    case "WINTER":
      return "themesSeasonWinter";
  }
}

function isRouteUnavailable(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 404 || err.status === 501);
}

function broadcastAppearanceRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(APPEARANCE_REFRESH_EVENT));
  }
}

function draftFromTheme(theme: ThemeDto): ThemeDraft {
  return {
    key: theme.key,
    name: theme.name,
    tagline: theme.tagline,
    enabled: theme.enabled,
    kind: theme.kind,
    season: theme.season,
    artworkKey: theme.artworkKey,
    motif: theme.motif,
    palette: {
      light: { ...theme.palette.light },
      dark: { ...theme.palette.dark },
    },
  };
}

function ThemeEditorModal({
  open,
  editingKey,
  initialDraft,
  saving,
  onClose,
  onSubmit,
}: {
  open: boolean;
  editingKey: string | null;
  initialDraft: ThemeDraft;
  saving: boolean;
  onClose: () => void;
  onSubmit: (draft: ThemeDraft) => Promise<void>;
}) {
  const { t } = useAdminCopy();
  const [draft, setDraft] = useState<ThemeDraft>(initialDraft);
  const [paletteMode, setPaletteMode] = useState<"light" | "dark">("light");
  const [formError, setFormError] = useState<string | null>(null);
  const uid = useId();

  useEffect(() => {
    if (open) {
      setDraft(initialDraft);
      setPaletteMode("light");
      setFormError(null);
    }
  }, [open, initialDraft]);

  const contrast = useMemo(() => auditThemeContrast(draft.palette), [draft.palette]);
  const isCreate = editingKey === null;
  const isDefault = draft.key === "default";
  const activePalette = draft.palette[paletteMode];
  const activeChecks = paletteMode === "light" ? contrast.light : contrast.dark;

  function setColor(mode: "light" | "dark", field: keyof ThemeModePalette, value: string) {
    setDraft((prev) => ({
      ...prev,
      palette: {
        ...prev.palette,
        [mode]: { ...prev.palette[mode], [field]: value },
      },
    }));
    if (formError) setFormError(null);
  }

  function applyPreset(presetKey: BundledArtworkKey) {
    const preset = BUILTIN_PALETTES[presetKey];
    if (!preset) return;
    setDraft((prev) => ({
      ...prev,
      palette: {
        light: { ...preset.light },
        dark: { ...preset.dark },
      },
    }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const code = validateThemeDraft(draft, isCreate);
    if (code) {
      setFormError(t(VALIDATION_ERROR_KEYS[code]));
      return;
    }
    setFormError(null);
    await onSubmit({
      ...draft,
      key: draft.key.trim().toLowerCase(),
      name: draft.name.trim(),
      tagline: draft.tagline.trim(),
      season: draft.kind === "SEASONAL" ? draft.season : undefined,
    });
  }

  if (!open) return null;

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      canClose={!saving}
      dismissOnBackdrop={false}
      ariaLabel={isCreate ? t("themesFormCreateTitle") : t("themesFormEditTitle")}
      testId="admin-theme-editor-dialog"
      panelClassName="ta-editor-dialog"
    >
      <div className="ta-editor-head">
        <h2>{isCreate ? t("themesFormCreateTitle") : t("themesFormEditTitle")}</h2>
        <button
          type="button"
          className="ta-icon-btn"
          aria-label={t("close")}
          disabled={saving}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <form className="ta-form" onSubmit={(e) => void handleSubmit(e)}>
        <div className="ta-form-grid">
          <div className="qt-field">
            <label htmlFor={`${uid}-key`} className="qt-field-label">
              {t("themesFieldKey")}
            </label>
            <input
              id={`${uid}-key`}
              type="text"
              className="ta-input"
              value={draft.key}
              disabled={!isCreate || saving}
              maxLength={48}
              placeholder="sen-hong"
              data-testid="theme-form-key"
              onChange={(e) => {
                const val = e.currentTarget.value.toLowerCase();
                setDraft((prev) => ({ ...prev, key: val }));
                if (formError) setFormError(null);
              }}
            />
            <span className="qt-field-hint">{t("themesFieldKeyHint")}</span>
          </div>

          <div className="qt-field">
            <label htmlFor={`${uid}-name`} className="qt-field-label">
              {t("themesFieldName")}
            </label>
            <input
              id={`${uid}-name`}
              type="text"
              className="ta-input"
              value={draft.name}
              disabled={saving}
              maxLength={80}
              required
              data-testid="theme-form-name"
              onChange={(e) => {
                const val = e.currentTarget.value;
                setDraft((prev) => ({ ...prev, name: val }));
                if (formError) setFormError(null);
              }}
            />
          </div>

          <div className="qt-field">
            <label htmlFor={`${uid}-tagline`} className="qt-field-label">
              {t("themesFieldTagline")}
            </label>
            <input
              id={`${uid}-tagline`}
              type="text"
              className="ta-input"
              value={draft.tagline}
              disabled={saving}
              maxLength={140}
              data-testid="theme-form-tagline"
              onChange={(e) => {
                const val = e.currentTarget.value;
                setDraft((prev) => ({ ...prev, tagline: val }));
              }}
            />
          </div>

          <div className="qt-field">
            <label htmlFor={`${uid}-kind`} className="qt-field-label">
              {t("themesFieldKind")}
            </label>
            <select
              id={`${uid}-kind`}
              className="ta-select"
              value={draft.kind}
              disabled={isDefault || saving}
              data-testid="theme-form-kind"
              onChange={(e) => {
                const nextKind = e.currentTarget.value as ThemeKind;
                setDraft((prev) => ({
                  ...prev,
                  kind: nextKind,
                  season: nextKind === "SEASONAL" ? prev.season ?? "SPRING" : undefined,
                }));
              }}
            >
              <option value="STANDARD">{t("themesStandardBadge")}</option>
              <option value="SEASONAL">{t("themesSeasonalBadge")}</option>
            </select>
          </div>

          {draft.kind === "SEASONAL" && (
            <div className="qt-field">
              <label htmlFor={`${uid}-season`} className="qt-field-label">
                {t("themesFieldSeason")}
              </label>
              <select
                id={`${uid}-season`}
                className="ta-select"
                value={draft.season ?? "SPRING"}
                disabled={saving}
                data-testid="theme-form-season"
                onChange={(e) => {
                  const season = e.currentTarget.value as ThemeSeason;
                  setDraft((prev) => ({ ...prev, season }));
                }}
              >
                {SEASONS.map((s) => (
                  <option key={s} value={s}>
                    {t(seasonAdminKey(s))}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="ta-switch-row">
            <label htmlFor={`${uid}-enabled`}>{t("themesFieldEnabled")}</label>
            <input
              id={`${uid}-enabled`}
              type="checkbox"
              checked={isDefault ? true : draft.enabled}
              disabled={isDefault || saving}
              data-testid="theme-form-enabled"
              onChange={(e) => {
                const checked = e.currentTarget.checked;
                setDraft((prev) => ({ ...prev, enabled: checked }));
              }}
            />
          </div>
        </div>

        {/* Bundled Artwork Picker */}
        <fieldset className="qt-field border-0 p-0 m-0">
          <legend className="qt-field-label mb-2">
            {t("themesFieldArtwork")}
          </legend>
          <div className="ta-asset-grid">
            {BUNDLED_ARTWORK_KEYS.map((artKey) => (
              <button
                key={artKey}
                type="button"
                aria-pressed={draft.artworkKey === artKey}
                className="ta-asset-option"
                data-testid={`theme-artwork-${artKey}`}
                disabled={saving}
                onClick={() => setDraft((prev) => ({ ...prev, artworkKey: artKey }))}
              >
                <span className="ta-asset-thumb">
                  {/* biome-ignore lint/performance/noImgElement: Bundled local SVG preview. */}
                  <img src={themeArtworkUrl(artKey)} alt="" width={160} height={90} />
                </span>
                <span>{artKey}</span>
              </button>
            ))}
          </div>
        </fieldset>

        {/* Bundled Motif Picker */}
        <fieldset className="qt-field border-0 p-0 m-0">
          <legend className="qt-field-label mb-2">
            {t("themesFieldMotif")}
          </legend>
          <div className="ta-asset-grid">
            {BUNDLED_MOTIF_KEYS.map((motifKey) => {
              const url = themeMotifUrl(motifKey);
              return (
                <button
                  key={motifKey}
                  type="button"
                  aria-pressed={draft.motif === motifKey}
                  className="ta-asset-option"
                  data-testid={`theme-motif-${motifKey}`}
                  disabled={saving}
                  onClick={() => setDraft((prev) => ({ ...prev, motif: motifKey }))}
                >
                  <span
                    className="ta-motif-thumb"
                    style={url ? { backgroundImage: `url(${url})` } : undefined}
                  >
                    {!url ? t("themesMotifNone") : ""}
                  </span>
                  <span>{motifKey === "none" ? t("themesMotifNone") : motifKey}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Palette Editor + Live Preview + Contrast Audit */}
        <section className="ta-palette-section" aria-label={t("themesPaletteTitle")}>
          <div className="ta-palette-toolbar">
            <div className="ta-mode-tabs" role="tablist" aria-label={t("themesPaletteTitle")}>
              <button
                type="button"
                role="tab"
                aria-selected={paletteMode === "light"}
                className="ta-mode-tab"
                data-testid="theme-palette-tab-light"
                onClick={() => setPaletteMode("light")}
              >
                {t("themesPaletteModeLight")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={paletteMode === "dark"}
                className="ta-mode-tab"
                data-testid="theme-palette-tab-dark"
                onClick={() => setPaletteMode("dark")}
              >
                {t("themesPaletteModeDark")}
              </button>
            </div>

            <label className="flex items-center gap-2 text-sm font-semibold">
              <span>{t("themesPalettePresetLabel")}</span>
              <select
                className="ta-select"
                style={{ width: "auto" }}
                defaultValue=""
                disabled={saving}
                onChange={(e) => {
                  const v = e.currentTarget.value as BundledArtworkKey | "";
                  if (v) applyPreset(v);
                }}
              >
                <option value="">—</option>
                {BUNDLED_ARTWORK_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="ta-palette-split">
            <div className="ta-color-grid">
              {PALETTE_FIELDS.map(({ field, labelKey }) => {
                const value = activePalette[field];
                const safePickerVal = isValidHexColor(value) ? value : "#000000";
                const fieldId = `${uid}-${paletteMode}-${field}`;
                return (
                  <div key={field} className="ta-color-field">
                    <label htmlFor={fieldId}>{t(labelKey)}</label>
                    <div className="ta-color-inputs">
                      <input
                        type="color"
                        aria-label={`${t(labelKey)} (${paletteMode})`}
                        className="ta-color-swatch"
                        value={safePickerVal}
                        disabled={saving}
                        onChange={(e) => setColor(paletteMode, field, e.currentTarget.value)}
                      />
                      <input
                        id={fieldId}
                        type="text"
                        className="ta-color-hex"
                        value={value}
                        maxLength={7}
                        disabled={saving}
                        data-testid={`theme-color-${paletteMode}-${field}`}
                        onChange={(e) => setColor(paletteMode, field, e.currentTarget.value.trim())}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="ta-preview-wrap">
              <span className="qt-field-label">{t("themesPreviewTitle")}</span>
              <div
                className="ta-preview-stage"
                data-testid="theme-live-preview"
                style={{
                  backgroundColor: activePalette.background,
                  borderColor: activePalette.border,
                  color: activePalette.text,
                }}
              >
                <div
                  className="ta-preview-card"
                  style={{
                    backgroundColor: activePalette.surface,
                    borderColor: activePalette.border,
                    color: activePalette.text,
                  }}
                >
                  <div
                    className="ta-preview-art"
                    style={{
                      backgroundColor: activePalette.surfaceAlt,
                      borderColor: activePalette.border,
                    }}
                  >
                    {/* biome-ignore lint/performance/noImgElement: Local bundled SVG illustration. */}
                    <img src={themeArtworkUrl(draft.artworkKey)} alt="" width={320} height={180} />
                  </div>
                  <span
                    className="ta-preview-chip"
                    style={{
                      backgroundColor: activePalette.surfaceAlt,
                      borderColor: activePalette.border,
                      color: activePalette.primary,
                    }}
                  >
                    {t("themesPreviewSampleChip")}
                  </span>
                  <strong style={{ color: activePalette.text, fontSize: "1rem" }}>
                    {t("themesPreviewSampleHeading")}
                  </strong>
                  <span style={{ color: activePalette.text, fontSize: "0.84rem" }}>
                    {t("themesPreviewSampleBody")}
                  </span>
                  <span style={{ color: activePalette.mutedText, fontSize: "0.78rem" }}>
                    {t("themesPreviewSampleMuted")}
                  </span>
                  <span
                    className="ta-preview-btn"
                    style={{
                      backgroundColor: activePalette.primary,
                      color: activePalette.primaryContrast,
                    }}
                  >
                    {t("themesPreviewSampleButton")}
                  </span>
                </div>
              </div>

              {/* WCAG AA Contrast Warnings */}
              <div className="ta-contrast-box" data-testid="theme-contrast-audit">
                <span className="qt-field-label">{t("themesContrastTitle")}</span>
                <div
                  className={`ta-contrast-summary ${
                    contrast.allPass ? "ta-contrast-summary-ok" : "ta-contrast-summary-warn"
                  }`}
                  role="status"
                >
                  {contrast.allPass ? (
                    <CheckCircle2 size={17} aria-hidden="true" className="shrink-0" />
                  ) : (
                    <AlertTriangle size={17} aria-hidden="true" className="shrink-0" />
                  )}
                  <span>
                    {contrast.allPass
                      ? t("themesContrastAllPass")
                      : t("themesContrastHasWarnings", { count: contrast.failures.length })}
                  </span>
                </div>
                <ul className="ta-contrast-list">
                  {activeChecks.map((check) => (
                    <li
                      key={check.pair}
                      className={`ta-contrast-item${check.pass ? "" : " ta-contrast-item-fail"}`}
                    >
                      <span>{t(CONTRAST_PAIR_LABELS[check.pair])}</span>
                      <span>
                        {check.ratio.toFixed(2)}:1 {check.pass ? "✓" : "⚠"}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {formError && (
          <div className="qt-dialog-error" role="alert" data-testid="theme-form-error">
            {formError}
          </div>
        )}

        <div className="qt-dialog-actions">
          <button
            type="button"
            className="qt-btn qt-btn-outline"
            disabled={saving}
            onClick={onClose}
          >
            {t("cancel")}
          </button>
          <button
            type="submit"
            className="qt-btn qt-btn-primary"
            disabled={saving}
            data-testid="theme-form-submit"
          >
            <Save size={16} aria-hidden="true" />
            <span>{saving ? t("themesFormSaving") : t("themesFormSave")}</span>
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}

export function ThemesAdmin() {
  const { t } = useAdminCopy();
  const { request } = useAppAccount();
  const [auth, setAuth] = useState<AdminAuth | null>(null);
  const [themes, setThemes] = useState<ThemeDto[]>([]);
  const [appearance, setAppearance] = useState<SiteAppearanceDto>({
    seasonalEnabled: false,
    activeSeasonalThemeKey: null,
    defaultThemeKey: "default",
  });
  const [seasonalEnabled, setSeasonalEnabled] = useState(false);
  const [seasonalKey, setSeasonalKey] = useState<string>("");
  const [busy, setBusy] = useState(true);
  const [notReady, setNotReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingSeasonal, setSavingSeasonal] = useState(false);
  const [mutatingKey, setMutatingKey] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editorDraft, setEditorDraft] = useState<ThemeDraft>(() => createEmptyThemeDraft());
  const [savingForm, setSavingForm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ThemeDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const versionRef = useRef(0);

  const load = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const version = ++versionRef.current;
    setBusy(true);
    setError(null);
    setNotReady(false);
    try {
      const currentAuth = await request("/api/v1/auth/me", decodeAdminAuth, {
        signal: controller.signal,
      });
      if (controller.signal.aborted || version !== versionRef.current) return;
      setAuth(currentAuth);
      if (!currentAuth.can("themes:read")) {
        setThemes([]);
        return;
      }
      const [list, siteApp] = await Promise.all([
        request("/api/v1/admin/themes", decodeAdminThemeList, { signal: controller.signal }),
        request("/api/v1/admin/appearance", decodeSiteAppearance, { signal: controller.signal }),
      ]);
      if (controller.signal.aborted || version !== versionRef.current) return;
      setThemes(list);
      setAppearance(siteApp);
      setSeasonalEnabled(siteApp.seasonalEnabled);
      setSeasonalKey(siteApp.activeSeasonalThemeKey ?? "");
    } catch (err) {
      if (controller.signal.aborted || version !== versionRef.current) return;
      if (isRouteUnavailable(err)) {
        setNotReady(true);
      } else {
        setError(t("themesLoadError"));
      }
    } finally {
      if (!controller.signal.aborted && version === versionRef.current) {
        setBusy(false);
      }
    }
  }, [request, t]);

  useEffect(() => {
    void load();
    return () => abortRef.current?.abort();
  }, [load]);

  const canRead = Boolean(auth?.can("themes:read"));
  const canWrite = Boolean(auth?.can("themes:write"));

  const seasonalOptions = useMemo(
    () => themes.filter((item) => item.kind === "SEASONAL" && item.enabled),
    [themes],
  );

  const resolvedSeasonalPreview = useMemo(() => {
    if (!seasonalEnabled) return null;
    if (seasonalKey) {
      return themes.find((item) => item.key === seasonalKey && item.enabled) ?? null;
    }
    const nowSeason = currentVietnamSeason();
    return (
      themes.find((item) => item.kind === "SEASONAL" && item.season === nowSeason && item.enabled) ??
      null
    );
  }, [seasonalEnabled, seasonalKey, themes]);

  async function saveSeasonal() {
    if (!canWrite || savingSeasonal) return;
    setSavingSeasonal(true);
    try {
      const updated = await request("/api/v1/admin/appearance", decodeSiteAppearance, {
        method: "PATCH",
        body: {
          seasonalEnabled,
          activeSeasonalThemeKey: seasonalKey || null,
          defaultThemeKey: appearance.defaultThemeKey || "default",
        },
      });
      setAppearance(updated);
      setSeasonalEnabled(updated.seasonalEnabled);
      setSeasonalKey(updated.activeSeasonalThemeKey ?? "");
      notify.success(t("themesSeasonalSaved"));
      broadcastAppearanceRefresh();
    } catch {
      notify.error(t("themesSeasonalSaveError"));
    } finally {
      setSavingSeasonal(false);
    }
  }

  async function toggleEnabled(theme: ThemeDto) {
    if (!canWrite || theme.key === "default" || mutatingKey) return;
    setMutatingKey(theme.key);
    try {
      const updated = await request(
        `/api/v1/admin/themes/${encodeURIComponent(theme.key)}`,
        decodeThemeDto,
        { method: "PATCH", body: { enabled: !theme.enabled } },
      );
      setThemes((prev) => prev.map((item) => (item.key === updated.key ? updated : item)));
      notify.success(updated.enabled ? t("themesToggledOn") : t("themesToggledOff"));
      broadcastAppearanceRefresh();
    } catch {
      notify.error(t("themesToggleError"));
    } finally {
      setMutatingKey(null);
    }
  }

  async function moveTheme(index: number, delta: -1 | 1) {
    if (!canWrite || mutatingKey) return;
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= themes.length) return;
    const reordered = [...themes];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(nextIndex, 0, moved);
    const updatedOrder = reordered.map((item, idx) => ({ ...item, order: idx }));
    setThemes(updatedOrder);
    setMutatingKey(moved.key);
    try {
      await request(
        "/api/v1/admin/themes/reorder",
        (raw) => (raw !== undefined ? raw : {}),
        { method: "POST", body: { keys: updatedOrder.map((item) => item.key) } },
      );
      notify.success(t("themesReordered"));
      broadcastAppearanceRefresh();
    } catch {
      notify.error(t("themesReorderError"));
      await load();
    } finally {
      setMutatingKey(null);
    }
  }

  async function submitEditor(draft: ThemeDraft) {
    if (!canWrite || savingForm) return;
    setSavingForm(true);
    try {
      const body = {
        ...(editingKey === null ? { key: draft.key } : {}),
        name: draft.name,
        tagline: draft.tagline,
        enabled: draft.key === "default" ? true : draft.enabled,
        kind: draft.key === "default" ? "STANDARD" : draft.kind,
        season: draft.key === "default" || draft.kind !== "SEASONAL" ? null : draft.season ?? "SPRING",
        artworkKey: draft.artworkKey,
        motif: draft.motif,
        palette: draft.palette,
      };
      if (editingKey === null) {
        await request("/api/v1/admin/themes", decodeThemeDto, { method: "POST", body });
      } else {
        await request(
          `/api/v1/admin/themes/${encodeURIComponent(editingKey)}`,
          decodeThemeDto,
          { method: "PATCH", body },
        );
      }
      setEditorOpen(false);
      notify.success(t("themesFormSaved"));
      broadcastAppearanceRefresh();
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.code === "APPEARANCE_TOO_LARGE") {
        notify.error(t("themesFormTooLargeError"));
      } else {
        notify.error(t("themesFormSaveError"));
      }
    } finally {
      setSavingForm(false);
    }
  }

  async function confirmDelete() {
    if (!canWrite || !deleteTarget || deleteTarget.key === "default" || deleting) return;
    setDeleting(true);
    try {
      await request(
        `/api/v1/admin/themes/${encodeURIComponent(deleteTarget.key)}`,
        (raw) => (raw !== undefined ? raw : {}),
        { method: "DELETE" },
      );
      setDeleteTarget(null);
      notify.success(t("themesDeleted"));
      broadcastAppearanceRefresh();
      await load();
    } catch {
      notify.error(t("themesDeleteError"));
    } finally {
      setDeleting(false);
    }
  }

  if (auth && !canRead) {
    return (
      <AdminAccessDenied
        testId="admin-themes-unauthorized"
        routeLabel={t("themesNav")}
        canBackOverview={auth.isStaff}
      />
    );
  }

  return (
    <div className="qt-page" data-testid="admin-themes-page">
      <div className="qt-page-header">
        <div className="qt-page-heading">
          <div className="flex flex-wrap items-center gap-2">
            <h1>{t("themesPageTitle")}</h1>
            {auth && !canWrite && <AdminBadge variant="neutral">{t("themesReadOnlyBadge")}</AdminBadge>}
          </div>
          <p>{t("themesPageSubtitle")}</p>
        </div>
        <div className="qt-page-actions">
          {canWrite && !notReady && (
            <button
              type="button"
              className="qt-btn qt-btn-primary"
              data-testid="admin-themes-create"
              onClick={() => {
                setEditingKey(null);
                setEditorDraft(createEmptyThemeDraft());
                setEditorOpen(true);
              }}
            >
              <Plus size={16} aria-hidden="true" />
              <span>{t("themesCreateBtn")}</span>
            </button>
          )}
          <button
            type="button"
            className="qt-btn qt-btn-outline"
            disabled={busy}
            data-testid="admin-themes-refresh"
            onClick={() => void load()}
          >
            <RefreshCw size={16} aria-hidden="true" />
            <span>{t("refresh")}</span>
          </button>
        </div>
      </div>

      {busy && themes.length === 0 && !notReady && <ListSkeleton variant="rows" count={4} />}

      {notReady && (
        <section className="ta-not-ready" role="status" data-testid="admin-themes-not-ready">
          <h2>{t("themesNotReadyTitle")}</h2>
          <p>{t("themesNotReadyBody")}</p>
        </section>
      )}

      {error && (
        <div className="qt-error-card" role="alert" data-testid="admin-themes-error">
          <span>{error}</span>
          <button
            type="button"
            className="qt-btn qt-btn-outline qt-btn-sm"
            onClick={() => void load()}
          >
            {t("tryAgain")}
          </button>
        </div>
      )}

      {!notReady && !error && auth && canRead && (
        <>
          {/* Seasonal panel */}
          <AdminSection
            title={t("themesSeasonalTitle")}
            description={t("themesSeasonalDesc")}
            icon={<Sparkles size={20} aria-hidden="true" />}
          >
            <div className="ta-seasonal-grid" data-testid="admin-seasonal-panel">
              <div className="ta-seasonal-controls">
                <div className="ta-switch-row">
                  <label htmlFor="admin-seasonal-enabled">{t("themesSeasonalToggle")}</label>
                  <input
                    id="admin-seasonal-enabled"
                    type="checkbox"
                    checked={seasonalEnabled}
                    disabled={!canWrite || savingSeasonal}
                    data-testid="admin-seasonal-toggle"
                    onChange={(e) => setSeasonalEnabled(e.currentTarget.checked)}
                  />
                </div>

                <div className="qt-field">
                  <label htmlFor="admin-seasonal-select" className="qt-field-label">
                    {t("themesSeasonalSelectLabel")}
                  </label>
                  <select
                    id="admin-seasonal-select"
                    className="ta-select"
                    value={seasonalKey}
                    disabled={!canWrite || !seasonalEnabled || savingSeasonal}
                    data-testid="admin-seasonal-select"
                    onChange={(e) => setSeasonalKey(e.currentTarget.value)}
                  >
                    <option value="">{t("themesSeasonalAutoOption")}</option>
                    {seasonalOptions.map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.name} ({item.season ? t(seasonAdminKey(item.season)) : item.key})
                      </option>
                    ))}
                  </select>
                </div>

                {canWrite && (
                  <div>
                    <button
                      type="button"
                      className="qt-btn qt-btn-primary"
                      disabled={savingSeasonal}
                      data-testid="admin-seasonal-save"
                      onClick={() => void saveSeasonal()}
                    >
                      <Save size={16} aria-hidden="true" />
                      <span>{savingSeasonal ? t("saving") : t("themesSeasonalSave")}</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="ta-seasonal-preview" data-testid="admin-seasonal-preview">
                <span className="ta-seasonal-preview-label">
                  {t("themesSeasonalCurrentPreview")}
                </span>
                {resolvedSeasonalPreview ? (
                  <div className="ta-seasonal-preview-card">
                    <span className="ta-seasonal-preview-thumb">
                      {/* biome-ignore lint/performance/noImgElement: Bundled local SVG preview. */}
                      <img
                        src={themeArtworkUrl(resolvedSeasonalPreview.artworkKey)}
                        alt=""
                        width={92}
                        height={52}
                      />
                    </span>
                    <div className="ta-seasonal-preview-meta">
                      <strong>{resolvedSeasonalPreview.name}</strong>
                      <span>
                        {resolvedSeasonalPreview.season
                          ? t(seasonAdminKey(resolvedSeasonalPreview.season))
                          : resolvedSeasonalPreview.key}
                        {resolvedSeasonalPreview.tagline
                          ? ` · ${resolvedSeasonalPreview.tagline}`
                          : ""}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="m-0 text-sm text-muted-foreground">
                    {t("themesSeasonalDisabledState")}
                  </p>
                )}
              </div>
            </div>
          </AdminSection>

          {/* Themes list */}
          <AdminSection
            title={t("themesListTitle", { count: themes.length })}
            icon={<Palette size={20} aria-hidden="true" />}
          >
            {themes.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("themesEmpty")}</p>
            ) : (
              <div className="ta-theme-list" data-testid="admin-themes-list">
                {themes.map((item, idx) => {
                  const isDefault = item.key === "default";
                  const rowBusy = mutatingKey === item.key;
                  return (
                    <article
                      key={item.key}
                      className="ta-theme-row"
                      data-testid={`admin-theme-row-${item.key}`}
                    >
                      <div className="ta-theme-thumb">
                        {/* biome-ignore lint/performance/noImgElement: Bundled local SVG preview. */}
                        <img
                          src={themeArtworkUrl(item.artworkKey)}
                          alt=""
                          width={128}
                          height={72}
                        />
                      </div>

                      <div className="ta-theme-info">
                        <div className="ta-theme-head">
                          <span className="ta-theme-name">{item.name}</span>
                          <span className="ta-theme-slug">{item.key}</span>
                          {isDefault ? (
                            <AdminBadge variant="blue">{t("themesBuiltInBadge")}</AdminBadge>
                          ) : item.kind === "SEASONAL" ? (
                            <AdminBadge variant="teal">
                              {t("themesSeasonalBadge")}
                              {item.season ? ` · ${t(seasonAdminKey(item.season))}` : ""}
                            </AdminBadge>
                          ) : (
                            <AdminBadge variant="neutral">{t("themesStandardBadge")}</AdminBadge>
                          )}
                          <AdminBadge variant={item.enabled ? "green" : "amber"}>
                            {item.enabled ? t("themesEnabled") : t("themesDisabled")}
                          </AdminBadge>
                        </div>

                        {item.tagline && <p className="ta-theme-tagline">{item.tagline}</p>}

                        <div className="ta-swatches">
                          <span className="ta-swatch-group">
                            <span>{t("themesPaletteModeLight")}</span>
                            <span
                              className="ta-swatch-dot"
                              style={{ backgroundColor: item.palette.light.primary }}
                            />
                            <span
                              className="ta-swatch-dot"
                              style={{ backgroundColor: item.palette.light.accent }}
                            />
                            <span
                              className="ta-swatch-dot"
                              style={{ backgroundColor: item.palette.light.background }}
                            />
                          </span>
                          <span className="ta-swatch-group">
                            <span>{t("themesPaletteModeDark")}</span>
                            <span
                              className="ta-swatch-dot"
                              style={{ backgroundColor: item.palette.dark.primary }}
                            />
                            <span
                              className="ta-swatch-dot"
                              style={{ backgroundColor: item.palette.dark.accent }}
                            />
                            <span
                              className="ta-swatch-dot"
                              style={{ backgroundColor: item.palette.dark.background }}
                            />
                          </span>
                        </div>

                        {isDefault && (
                          <span className="text-xs text-muted-foreground">
                            {t("themesDefaultAlwaysOn")}
                          </span>
                        )}
                      </div>

                      {canWrite && (
                        <div className="ta-theme-actions">
                          <div className="ta-order-group">
                            <button
                              type="button"
                              className="ta-icon-btn"
                              aria-label={t("themesMoveUp", { name: item.name })}
                              disabled={idx === 0 || Boolean(mutatingKey)}
                              data-testid={`admin-theme-up-${item.key}`}
                              onClick={() => void moveTheme(idx, -1)}
                            >
                              <ArrowUp size={16} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="ta-icon-btn"
                              aria-label={t("themesMoveDown", { name: item.name })}
                              disabled={idx === themes.length - 1 || Boolean(mutatingKey)}
                              data-testid={`admin-theme-down-${item.key}`}
                              onClick={() => void moveTheme(idx, 1)}
                            >
                              <ArrowDown size={16} aria-hidden="true" />
                            </button>
                          </div>

                          <button
                            type="button"
                            className="qt-btn qt-btn-outline qt-btn-sm"
                            aria-label={t("themesToggleAria", { name: item.name })}
                            aria-pressed={item.enabled}
                            disabled={isDefault || rowBusy}
                            data-testid={`admin-theme-toggle-${item.key}`}
                            onClick={() => void toggleEnabled(item)}
                          >
                            {item.enabled ? t("themesEnabled") : t("themesDisabled")}
                          </button>

                          <button
                            type="button"
                            className="qt-btn qt-btn-outline qt-btn-sm"
                            disabled={rowBusy}
                            data-testid={`admin-theme-edit-${item.key}`}
                            onClick={() => {
                              setEditingKey(item.key);
                              setEditorDraft(draftFromTheme(item));
                              setEditorOpen(true);
                            }}
                          >
                            <Edit3 size={15} aria-hidden="true" />
                            <span>{t("themesEditAction")}</span>
                          </button>

                          {!isDefault && (
                            <button
                              type="button"
                              className="qt-btn qt-btn-danger-outline qt-btn-sm"
                              disabled={rowBusy}
                              data-testid={`admin-theme-delete-${item.key}`}
                              onClick={() => setDeleteTarget(item)}
                            >
                              <Trash2 size={15} aria-hidden="true" />
                              <span>{t("themesDeleteAction")}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </AdminSection>
        </>
      )}

      <ThemeEditorModal
        open={editorOpen}
        editingKey={editingKey}
        initialDraft={editorDraft}
        saving={savingForm}
        onClose={() => setEditorOpen(false)}
        onSubmit={submitEditor}
      />

      {deleteTarget && (
        <ModalDialog
          open
          onClose={() => {
            if (!deleting) setDeleteTarget(null);
          }}
          canClose={!deleting}
          ariaLabel={t("themesDeleteTitle")}
          testId="admin-theme-delete-dialog"
          panelClassName="qt-dialog"
        >
          <h2>{t("themesDeleteTitle")}</h2>
          <p>{t("themesDeleteConfirm", { name: deleteTarget.name })}</p>
          <div className="qt-dialog-actions">
            <button
              type="button"
              className="qt-btn qt-btn-outline"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              {t("cancel")}
            </button>
            <button
              type="button"
              className="qt-btn qt-btn-danger"
              disabled={deleting}
              data-testid="admin-theme-delete-confirm"
              onClick={() => void confirmDelete()}
            >
              {deleting ? t("processing") : t("themesDeleteAction")}
            </button>
          </div>
        </ModalDialog>
      )}
    </div>
  );
}
