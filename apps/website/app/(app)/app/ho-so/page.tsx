"use client";
import { useAppLabel } from "../../../../lib/i18n/app-label";
import { useT } from "../../../../lib/i18n/client";
import { TeacherEntry } from "../../../../components/teacher-entry";


import { Award, BellRing, ChevronRight, Info, type LucideIcon, LogOut, Palette, RefreshCw, Shield, User, Volume2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { AppHeaderContent, useDesktopLayout } from "../../../../components/app-shell";
import { useOptionalThemeAppearance } from "../../../../components/theme-provider";
import { Button } from "../../../../components/ui-app/button";
import { FirstRunReset } from "../../../../components/first-run-gate";
import { profileRead, settingsRead } from "../../../../lib/app-reads";
import { themeArtworkUrl, themeHeroBackdropCss } from "../../../../lib/themes";
import { LearningError } from "../tu-dien/learn-controls";
import { useLearningPage } from "../tu-dien/use-learning-page";
import { AccountLoading, decodeAccountSettings, decodeProfile, ProfileAvatar } from "./account-ui";
import { AboutPanel } from "./panels/about-panel";
import { AppearancePanel } from "./panels/appearance-panel";
import { PrivacyPanel } from "./panels/privacy-panel";
import { ProfilePanel } from "./panels/profile-panel";
import { ReminderPanel } from "./panels/reminder-panel";
import { SyncPanel } from "./panels/sync-panel";
import { VoicePanel } from "./panels/voice-panel";
import { ProfileRewardsSection } from "./profile-rewards";

type Section = "ho-so" | "phan-thuong" | "giong-doc" | "giao-dien" | "lich-hoc" | "dong-bo" | "quyen-rieng-tu" | "thong-tin";
const sections: readonly { id: Section; title: string; hint: string; icon: LucideIcon }[] = [
  { id: "ho-so", title: "Hồ sơ", hint: "Thông tin tài khoản và vai trò sử dụng", icon: User },
  { id: "phan-thuong", title: "Phần thưởng", hint: "Huy hiệu, danh hiệu và mốc học liên tục", icon: Award },
  { id: "giong-doc", title: "Giọng đọc", hint: "Tốc độ, cao độ và tự động phát âm thanh", icon: Volume2 },
  { id: "giao-dien", title: "Giao diện & Trợ năng", hint: "Chế độ tối, cỡ chữ và ngôn ngữ", icon: Palette },
  { id: "lich-hoc", title: "Lịch nhắc học", hint: "Giờ và ngày nhắc học", icon: BellRing },
  { id: "dong-bo", title: "Đồng bộ", hint: "Trạng thái sao lưu từ điển & hội thoại", icon: RefreshCw },
  { id: "quyen-rieng-tu", title: "Quyền riêng tư", hint: "Chính sách, phiên đăng nhập và dữ liệu cá nhân", icon: Shield },
  { id: "thong-tin", title: "Thông tin ứng dụng", hint: "Phiên bản SignVoice Web & hỗ trợ", icon: Info },
];
// Old routes redirect here with ?muc=<old section>; the password form used to be a separate screen inside the profile section.
const legacy: Record<string, { section: Section; password?: true }> = { "mat-khau": { section: "ho-so", password: true } };

function readSection(value: string) {
  const target = legacy[value] ?? { section: value as Section };
  const found = sections.find((item) => item.id === target.section);
  return found ? { section: found.id, password: target.password === true } : undefined;
}

type View = { name: string; color: number; image?: string; line: string; synced: boolean; top?: ReactNode; renderProfile: (passwordStart: boolean) => ReactNode };

function HubView({ name, color, image, line, synced, top, renderProfile }: View) {
  const label = useAppLabel();
  const t = useT("app");
  const { logout } = useAppAccount();
  const desktop = useDesktopLayout();
  const muc = useSearchParams().get("muc") ?? "";
  const initial = readSection(muc);
  const [open, setOpen] = useState<Section | undefined>(initial?.section);
  const [password, setPassword] = useState(initial?.password ?? false);
  const items = sections;
  const active = open ?? (desktop ? items[0].id : undefined);

  useEffect(() => {
    const target = readSection(muc);
    setOpen(target?.section);
    setPassword(target?.password ?? false);
  }, [muc]);

  function choose(id: Section) {
    const next = !desktop && active === id ? undefined : id;
    setOpen(next);
    setPassword(false);
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("muc", next);
    else url.searchParams.delete("muc");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function panel(id: Section): ReactNode {
    switch (id) {
      case "ho-so": return renderProfile(password);
      case "phan-thuong": return <ProfileRewardsSection />;
      case "giong-doc": return <VoicePanel />;
      case "giao-dien": return <AppearancePanel />;
      case "lich-hoc": return <ReminderPanel />;
      case "dong-bo": return <SyncPanel />;
      case "quyen-rieng-tu": return <PrivacyPanel />;
      case "thong-tin": return <AboutPanel />;
    }
  }

  const activeItem = items.find((item) => item.id === active);
  const themeCtx = useOptionalThemeAppearance();
  const artworkKey = themeCtx?.resolved.theme.artworkKey ?? "default";
  return <div className="account-page account-hub">
    <AppHeaderContent title={t("profileSettings")} />
    {top}
    <header className="account-hub-head">
      <h2>{t("profileSettings")}</h2>
      <p>{t("manageYourAccountVietnameseVoiceAccessibilityAnd")}</p>
    </header>
    <FirstRunReset />
    <section className="account-hub-identity sv-hero-shell" aria-label={t("account")} data-testid="profile-theme-hero">
      <div
        className="sv-hero-art"
        aria-hidden="true"
        style={{ "--sv-hero-art-bg": themeHeroBackdropCss(artworkKey) } as CSSProperties}
      >
        {/* biome-ignore lint/performance/noImgElement: Local bundled SVG theme banner. */}
        <img
          src={themeArtworkUrl(artworkKey)}
          alt=""
          width={320}
          height={180}
          loading="eager"
          decoding="async"
        />
      </div>
      <div className="sv-hero-body account-hub-identity-body">
        <ProfileAvatar name={name} color={color} image={image} />
        <div className="account-hub-who">
          <div className="account-hub-name"><h3>{name}</h3>{synced && <span className="account-badge">{t("synced")}</span>}</div>
          <p className="account-muted">{line}</p>
        </div>
      </div>
    </section>
    <div className="account-split">
      <nav className="account-menu" aria-label={t("settingsSections")}>
        {items.map((item, index) => {
          const Icon = item.icon;
          const selected = active === item.id;
          return <div key={item.id} className="account-menu-item" data-selected={selected} style={{ order: index * 2 }}>
            <button type="button" id={`muc-${item.id}`} aria-expanded={selected} aria-controls={selected ? `panel-${item.id}` : undefined} onClick={() => choose(item.id)}>
              <span className="account-menu-icon"><Icon size={20} strokeWidth={1.85} aria-hidden="true" /></span>
              <span className="account-menu-text"><strong>{label(item.title)}</strong><small>{label(item.hint)}</small></span>
              <ChevronRight className="account-menu-chevron" size={18} aria-hidden="true" />
            </button>
          </div>;
        })}
        <TeacherEntry />
        <Button variant="ghost" className="account-danger" style={{ order: items.length * 2 + 2 }} onClick={() => void logout()}>
          <LogOut size={20} strokeWidth={1.85} aria-hidden="true" />{t("signOut")}
        </Button>
      </nav>
      {/* One panel in one place: CSS puts it beside the list (desktop) or right under its item (mobile accordion), so a layout flip never remounts it. */}
      {activeItem && <section id={`panel-${activeItem.id}`} className="account-detail" style={{ order: items.indexOf(activeItem) * 2 + 1 }} aria-labelledby={desktop ? "account-detail-title" : `muc-${activeItem.id}`}>
        <h3 id="account-detail-title">{label(activeItem.title)}</h3>
        {panel(activeItem.id)}
      </section>}
    </div>
  </div>;
}

function AccountHub() {
  const label = useAppLabel();
  const t = useT("app");
  const { displayName, email } = useAppAccount();
  const profile = useLearningPage(profileRead, decodeProfile);
  const settings = useLearningPage(settingsRead, decodeAccountSettings);
  const reload = () => { profile.reload(); settings.reload(); };
  const reloadProfile = profile.reload;
  useEffect(() => {
    window.addEventListener("signvoice:profile-saved", reloadProfile);
    return () => window.removeEventListener("signvoice:profile-saved", reloadProfile);
  }, [reloadProfile]);
  const failed = profile.failed || settings.failed;
  return <HubView name={profile.data?.name ?? displayName} color={settings.data?.color ?? 0} image={profile.data?.avatar}
    synced={Boolean(profile.data) && !profile.failed}
    line={`${profile.data?.email ?? email}${profile.data ? ` • ${label(profile.data.roleLabel)}` : ""}`}
    top={failed ? <LearningError message={t("unableToLoadYourProfilePleaseTry")} retry={reload} /> : undefined}
    renderProfile={(passwordStart) => profile.data && settings.data
      ? <ProfilePanel profile={profile.data} color={settings.data.color} passwordStart={passwordStart} />
      : failed ? null : <AccountLoading />} />;
}

export default function ProfilePage() {
  return <AccountHub />;
}
