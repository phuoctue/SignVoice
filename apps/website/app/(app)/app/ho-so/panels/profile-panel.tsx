"use client";
import { useT } from "../../../../../lib/i18n/client";


import { Camera, ChevronDown, LockKeyhole } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { AvatarWithFrame } from "../../../../../components/avatar-with-frame";
import { Button } from "../../../../../components/ui-app/button";
import { record } from "../../../../../lib/auth-session";
import { notify } from "../../../../../lib/notify";
import { resizeAvatar } from "../../tu-dien/bo-suu-tap/collection-editor";
import { avatarColors, decodeAccountSettings, decodeProfile } from "../account-ui";
import { CollapsibleAvatarPicker } from "../collapsible-avatar-picker";
import { useEquippedCosmetics } from "../reward-visuals";
import { PasswordForm } from "./password-form";

type Profile = NonNullable<ReturnType<typeof decodeProfile>>;

function ProfileEditor({ initial, initialColor, passwordStart }: { initial: Profile; initialColor: number; passwordStart: boolean }) {
  const t = useT("app");
  const { request } = useAppAccount();
  const cosmetics = useEquippedCosmetics();
  const [saved, setSaved] = useState(initial);
  const [savedColor, setSavedColor] = useState(initialColor);
  const [name, setName] = useState(initial.name);
  const [email, setEmail] = useState(initial.email);
  const [password, setPassword] = useState("");
  const [avatar, setAvatar] = useState(initial.avatar);
  const [preview, setPreview] = useState<string>();
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [color, setColor] = useState(initialColor);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState("");
  const [passwordOpen, setPasswordOpen] = useState(passwordStart);
  useEffect(() => { if (passwordStart) setPasswordOpen(true); }, [passwordStart]);
  const fileInput = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; controller.current?.abort(); }; }, []);
  const local = saved.accountType === "LOCAL";
  const emailChanged = local && email.trim().toLowerCase() !== saved.email;

  async function pick(file: File) {
    setPicking(true);
    setError("");
    try {
      const raster = await resizeAvatar(file, 512);
      if (!raster) throw new Error("Invalid avatar");
      if (mounted.current) { setPreview(raster); setRemoveAvatar(false); }
    } catch {
      if (mounted.current) setError(t("chooseAJPGPNGOrWebPImage"));
    } finally {
      if (mounted.current) setPicking(false);
    }
  }

  async function save() {
    if (controller.current || picking) return;
    if (name.trim().length < 2 || name.trim().length > 50) {
      setError(t("yourNameMustHave2To50"));
      return;
    }
    const action = new AbortController();
    controller.current = action;
    setBusy(true);
    setError("");
    let profileSaved = false;
    try {
      if (name.trim() !== saved.name || emailChanged || preview || removeAvatar) {
        const updated = await request("/api/v1/users/profile", decodeProfile, {
          method: "PATCH", signal: action.signal,
          body: {
            displayName: name.trim(), ...(preview ? { avatarImage: preview } : removeAvatar ? { avatarUrl: "" } : {}),
            ...(emailChanged ? { email: email.trim().toLowerCase(), currentPassword: password } : {}),
          },
        });
        if (action.signal.aborted) return;
        profileSaved = true;
        setSaved(updated);
        setName(updated.name);
        setEmail(updated.email);
        setPassword("");
        setAvatar(updated.avatar);
        setPreview(undefined);
        setRemoveAvatar(false);
        window.dispatchEvent(new CustomEvent("signvoice:profile-saved", { detail: { displayName: updated.name, email: updated.email } }));
      }
      if (savedColor !== color) {
        const updated = await request("/api/v1/users/settings", decodeAccountSettings, { method: "PATCH", body: { avatarColor: color }, signal: action.signal });
        if (action.signal.aborted) return;
        setSavedColor(updated.color);
      }
      if (!action.signal.aborted) notify.success(t("profileSavedToTheServer"));
    } catch (failure) {
      const code = record(failure)?.code;
      if (!action.signal.aborted) setError(profileSaved ? t("profileSavedUnableToSaveTheAvatar")
        : code === "PASSWORD_PROOF_INVALID" ? t("yourCurrentPasswordIsIncorrect")
        : code === "AUTH_EMAIL_ALREADY_EXISTS" ? t("thisEmailIsAlreadyInUse") : t("unableToSaveYourProfilePleaseTry"));
    } finally {
      if (!action.signal.aborted) { controller.current = null; setBusy(false); }
    }
  }

  return <>
    <form className="account-form" aria-busy={busy || picking} onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="account-avatar-tools">
        <div className="a2-profile-avatar-slot">
          <button type="button" className="account-avatar-pick a2-profile-avatar-btn" aria-label={picking ? t("selectingImage") : t("changeAvatar")} disabled={busy || picking} onClick={() => fileInput.current?.click()}>
            <AvatarWithFrame
              avatarSrc={preview || (!cosmetics.picture?.avatarKey ? avatar : undefined)}
              avatarKey={!preview ? cosmetics.picture?.avatarKey : undefined}
              name={name}
              frameStyle={cosmetics.frame?.frameStyle}
              size={92}
              backgroundColor={avatarColors[color]}
              decorative
            />
            <span className="account-avatar-badge" aria-hidden="true"><Camera size={16} strokeWidth={2} /></span>
          </button>
          {cosmetics.title?.name && (
            <small className="a2-profile-equipped-title">{cosmetics.title.name}</small>
          )}
        </div>
        <input type="file" accept="image/jpeg,image/png,image/webp" ref={fileInput} hidden disabled={busy || picking}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void pick(file);
          }} />
        {(preview || avatar) && <Button variant="ghost" type="button" disabled={busy || picking} onClick={() => {
          setPreview(undefined); setAvatar(""); setRemoveAvatar(Boolean(saved.avatar));
        }}>{t("removeAvatar")}</Button>}
        {picking && <p role="status">{t("preparingAvatar")}</p>}
        <fieldset className="account-avatars"><legend className="sr-only">{t("avatarColor")}</legend>
          {avatarColors.map((value, index) => <button key={value} type="button" aria-label={t("avatarColorNumber", { number: index + 1 })}
            aria-pressed={color === index} disabled={busy} onClick={() => {setColor(index);void request("/api/v1/users/settings",record,{method:"PATCH",body:{avatarPicture:""}}).then(()=>window.dispatchEvent(new Event("signvoice:rewards-equipped"))).catch(()=>notify.error(t("unableToChangeYourAvatarPleaseTry")));}}>
            <span style={{ backgroundColor: value }}>{color === index ? "✓" : ""}</span>
          </button>)}
        </fieldset>
      </div>
      <div className="account-fields">
        <label><span>{t("fullName")}</span><input autoComplete="name" required minLength={2} maxLength={50} value={name} readOnly={busy} onChange={(event) => setName(event.currentTarget.value)} /></label>
        <label><span>Email</span><input type="email" autoComplete="email" required={local} maxLength={254} value={email} readOnly={busy || !local} aria-describedby={!local ? "profile-email-help" : undefined} onChange={(event) => setEmail(event.currentTarget.value)} /></label>
        {!local && <p id="profile-email-help" className="account-note-inline">{t("yourSignInProviderManagesThisEmail")}</p>}
        {emailChanged && <label><span>{t("currentPasswordToChangeEmail")}</span><input type="password" autoComplete="current-password" required maxLength={128}
          value={password} readOnly={busy} onChange={(event) => setPassword(event.currentTarget.value)} /></label>}
      </div>
      {error && <p className="hub-error" role="alert">{error}</p>}
      <Button type="submit" disabled={busy || picking}>{busy ? t("saving") : t("saveChanges")}</Button>
    </form>
    <CollapsibleAvatarPicker userName={name} fallbackColor={avatarColors[color]} />
    {(local || saved.accountType === "GOOGLE") && <div className="account-security">
      <h3>{t("signInSecurity")}</h3>
      <Button type="button" variant="outline" className="account-security-toggle" aria-expanded={passwordOpen} aria-controls={passwordOpen ? "account-password-form" : undefined}
        onClick={() => setPasswordOpen((open) => !open)}>
        <LockKeyhole aria-hidden="true" />{local ? t("changePassword") : t("setPassword")}<ChevronDown className="account-chevron" aria-hidden="true" />
      </Button>
      {passwordOpen && <div id="account-password-form"><PasswordForm accountType={saved.accountType} /></div>}
    </div>}
  </>;
}

export function ProfilePanel({ profile, color, passwordStart }: { profile: Profile; color: number; passwordStart: boolean }) {
  return <ProfileEditor initial={profile} initialColor={color} passwordStart={passwordStart} />;
}
