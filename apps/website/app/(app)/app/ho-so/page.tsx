"use client";

import { Bell, Headphones, Info, LogOut, Pencil, RefreshCw, Shield, SunMoon } from "lucide-react";
import dynamic from "next/dynamic";
import { useAppAccount } from "../../../../components/app-session-guard";
import { AppHeaderContent, useDesktopLayout } from "../../../../components/app-shell";
import { Button } from "../../../../components/ui-app/button";
import { profileRead, settingsRead } from "../../../../lib/app-reads";
import { privacyPath, profileEditPath } from "../../../../lib/app-routes";
import { LearningError, LearningRefresh } from "../tu-dien/learn-controls";
import { useLearningPage } from "../tu-dien/use-learning-page";
import { AccountLoading, AccountTile, decodeAccountSettings, decodeProfile, ProfileAvatar } from "./account-ui";

const GuestPanel = dynamic(() => import("../../../../components/guest-area").then((module) => module.GuestPanel));

function AccountGroups({ logoutLabel }: { logoutLabel: string }) {
  const { logout } = useAppAccount();
  return <div className="account-groups">
    <section className="account-group">
      <h2>Tài khoản</h2>
      <AccountTile href={profileEditPath} label="Chỉnh sửa hồ sơ" icon={Pencil} />
      <AccountTile href={privacyPath} label="Quyền riêng tư" icon={Shield} />
    </section>
    <section className="account-group">
      <h2>Ứng dụng</h2>
      <AccountTile href="/app/ho-so/giong-doc" label="Cài đặt giọng nói" icon={Headphones} />
      <AccountTile href="/app/ho-so/giao-dien" label="Giao diện & Trợ năng" icon={SunMoon} />
      <AccountTile href="/app/ho-so/lich-hoc" label="Lịch học" icon={Bell} />
      <AccountTile href="/app/ho-so/dong-bo" label="Đồng bộ dữ liệu" icon={RefreshCw} />
    </section>
    <section className="account-group">
      <h2>Khác</h2>
      <AccountTile href="/app/ho-so/thong-tin" label="Thông tin ứng dụng" icon={Info} />
      <Button variant="ghost" className="account-danger" onClick={() => void logout()}>
        <LogOut size={20} strokeWidth={1.85} aria-hidden="true" />{logoutLabel}
      </Button>
    </section>
  </div>;
}

/** Reads only the trial status: profile and settings are closed once the trial ends. */
function GuestProfile() {
  const { displayName } = useAppAccount();
  const desktop = useDesktopLayout();
  return <div className="account-page account-overview">
    <AppHeaderContent title={desktop ? "Hồ sơ" : "Cá nhân"} />
    <div className="account-profile-layout">
      <section className="account-identity guest-identity">
        <ProfileAvatar name={displayName} color={0} />
        <h2>{displayName}</h2>
        <small>Người dùng</small>
        <GuestPanel />
      </section>
      <AccountGroups logoutLabel={desktop ? "Đăng xuất" : "Kết thúc dùng thử"} />
    </div>
  </div>;
}

export default function ProfilePage() {
  return useAppAccount().isGuest ? <GuestProfile /> : <AccountProfile />;
}

function AccountProfile() {
  const { displayName, email } = useAppAccount();
  const desktop = useDesktopLayout();
  const profile = useLearningPage(profileRead, decodeProfile);
  const settings = useLearningPage(settingsRead, decodeAccountSettings);
  const reload = () => { profile.reload(); settings.reload(); };
  const name = profile.data?.name ?? displayName;
  return <div className="account-page account-overview">
    <AppHeaderContent title={desktop ? "Hồ sơ" : "Cá nhân"} />
    <LearningRefresh refresh={reload} busy={profile.busy || settings.busy} toolbar={false} />
    {(profile.busy || settings.busy) && <AccountLoading />}
    {(profile.failed || settings.failed) && <LearningError message="Chưa tải được hồ sơ. Hãy thử lại." retry={reload} />}
    <div className="account-profile-layout">
      <section className="account-identity">
        <ProfileAvatar name={name} color={settings.data?.color ?? 0} image={profile.data?.avatar} />
        <h2>{name}</h2>
        <p>{profile.data?.email ?? email}</p>
        {profile.data && <small>{profile.data.roleLabel}</small>}
      </section>
      <AccountGroups logoutLabel="Đăng xuất" />
    </div>
  </div>;
}
