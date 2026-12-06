"use client";

import { Award, BellRing, ChevronRight, Info, type LucideIcon, LogOut, Palette, RefreshCw, Shield, User, Volume2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { AppHeaderContent, useDesktopLayout } from "../../../../components/app-shell";
import { Button } from "../../../../components/ui-app/button";
import { FirstRunReset } from "../../../../components/first-run-gate";
import { profileRead, settingsRead } from "../../../../lib/app-reads";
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

const GuestPanel = dynamic(() => import("../../../../components/guest-area").then((module) => module.GuestPanel));

type Section = "ho-so" | "phan-thuong" | "giong-doc" | "giao-dien" | "lich-hoc" | "dong-bo" | "quyen-rieng-tu" | "thong-tin";
const sections: readonly { id: Section; title: string; hint: string; icon: LucideIcon; guest?: true }[] = [
  { id: "ho-so", title: "Hồ sơ", hint: "Thông tin tài khoản và vai trò sử dụng", icon: User },
  { id: "phan-thuong", title: "Phần thưởng", hint: "Huy hiệu, danh hiệu và mốc học liên tục", icon: Award },
  { id: "giong-doc", title: "Giọng đọc", hint: "Tốc độ, cao độ và tự động phát âm thanh", icon: Volume2, guest: true },
  { id: "giao-dien", title: "Giao diện & Trợ năng", hint: "Chế độ tối, cỡ chữ và độ tương phản cao", icon: Palette, guest: true },
  { id: "lich-hoc", title: "Lịch nhắc học", hint: "Giờ và ngày nhắc học", icon: BellRing },
  { id: "dong-bo", title: "Đồng bộ", hint: "Trạng thái sao lưu từ điển & hội thoại", icon: RefreshCw },
  { id: "quyen-rieng-tu", title: "Quyền riêng tư", hint: "Chính sách, phiên đăng nhập và dữ liệu cá nhân", icon: Shield },
  { id: "thong-tin", title: "Thông tin ứng dụng", hint: "Phiên bản SignVoice Web & hỗ trợ", icon: Info },
];
// Old routes redirect here with ?muc=<old section>; the password form used to be a separate screen inside the profile section.
const legacy: Record<string, { section: Section; password?: true }> = { "mat-khau": { section: "ho-so", password: true } };

function readSection(value: string, guest: boolean) {
  const target = legacy[value] ?? { section: value as Section };
  const found = sections.find((item) => item.id === target.section && (!guest || item.guest));
  return found ? { section: found.id, password: target.password === true } : undefined;
}

type View = { guest: boolean; name: string; color: number; image?: string; line: string; synced: boolean; top?: ReactNode; renderProfile: (passwordStart: boolean) => ReactNode };

function HubView({ guest, name, color, image, line, synced, top, renderProfile }: View) {
  const { logout } = useAppAccount();
  const desktop = useDesktopLayout();
  const muc = useSearchParams().get("muc") ?? "";
  const initial = readSection(muc, guest);
  const [open, setOpen] = useState<Section | undefined>(initial?.section);
  const [password, setPassword] = useState(initial?.password ?? false);
  const items = sections.filter((item) => !guest || item.guest);
  // A trial guest reads nothing until a section is opened.
  const active = open ?? (desktop && !guest ? items[0].id : undefined);

  useEffect(() => {
    const target = readSection(muc, guest);
    setOpen(target?.section);
    setPassword(target?.password ?? false);
  }, [guest, muc]);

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
  return <div className="account-page account-hub">
    <AppHeaderContent title="Cá nhân & Cài đặt" />
    {top}
    <header className="account-hub-head">
      <h2>Cá nhân &amp; Cài đặt</h2>
      <p>Quản lý tài khoản, giọng đọc tiếng Việt, giao diện trợ năng và quyền riêng tư.</p>
    </header>
    {!guest && <FirstRunReset />}
    <section className="account-hub-identity" aria-label="Tài khoản">
      <ProfileAvatar name={name} color={color} image={image} />
      <div className="account-hub-who">
        <div className="account-hub-name"><h3>{name}</h3>{synced && <span className="account-badge">Đã đồng bộ</span>}</div>
        <p className="account-muted">{line}</p>
      </div>
      {guest && <div className="account-hub-guest"><GuestPanel /></div>}
    </section>
    <div className="account-split">
      <nav className="account-menu" aria-label="Mục cài đặt">
        {items.map((item, index) => {
          const Icon = item.icon;
          const selected = active === item.id;
          return <div key={item.id} className="account-menu-item" data-selected={selected} style={{ order: index * 2 }}>
            <button type="button" id={`muc-${item.id}`} aria-expanded={selected} aria-controls={selected ? `panel-${item.id}` : undefined} onClick={() => choose(item.id)}>
              <span className="account-menu-icon"><Icon size={20} strokeWidth={1.85} aria-hidden="true" /></span>
              <span className="account-menu-text"><strong>{item.title}</strong><small>{item.hint}</small></span>
              <ChevronRight className="account-menu-chevron" size={18} aria-hidden="true" />
            </button>
          </div>;
        })}
        <Button variant="ghost" className="account-danger" style={{ order: items.length * 2 + 2 }} onClick={() => void logout()}>
          <LogOut size={20} strokeWidth={1.85} aria-hidden="true" />{guest && !desktop ? "Kết thúc dùng thử" : "Đăng xuất"}
        </Button>
      </nav>
      {/* One panel in one place: CSS puts it beside the list (desktop) or right under its item (mobile accordion), so a layout flip never remounts it. */}
      {activeItem && <section id={`panel-${activeItem.id}`} className="account-detail" style={{ order: items.indexOf(activeItem) * 2 + 1 }} aria-labelledby={desktop ? "account-detail-title" : `muc-${activeItem.id}`}>
        <h3 id="account-detail-title">{activeItem.title}</h3>
        {panel(activeItem.id)}
      </section>}
    </div>
  </div>;
}

/** Reads only the trial status: profile and settings are closed once the trial ends. */
function GuestHub() {
  const { displayName } = useAppAccount();
  return <HubView guest name={displayName} color={0} line="Người dùng · Dùng thử" synced={false}
    renderProfile={() => null} />;
}

function AccountHub() {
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
  return <HubView guest={false} name={profile.data?.name ?? displayName} color={settings.data?.color ?? 0} image={profile.data?.avatar}
    synced={Boolean(profile.data) && !profile.failed}
    line={`${profile.data?.email ?? email}${profile.data ? ` • ${profile.data.roleLabel}` : ""}`}
    top={failed ? <LearningError message="Chưa tải được hồ sơ. Hãy thử lại." retry={reload} /> : undefined}
    renderProfile={(passwordStart) => profile.data && settings.data
      ? <ProfilePanel profile={profile.data} color={settings.data.color} passwordStart={passwordStart} />
      : failed ? null : <AccountLoading />} />;
}

export default function ProfilePage() {
  return useAppAccount().isGuest ? <GuestHub /> : <AccountHub />;
}
