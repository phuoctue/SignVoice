"use client";

import { Pencil, Shield } from "lucide-react";
import dynamic from "next/dynamic";
import { useAppAccount } from "../../../../components/app-session-guard";
import { useDesktopLayout } from "../../../../components/app-shell";
import { Button } from "../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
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
      <AccountTile href="/app/ho-so/giong-doc" label="Cài đặt giọng nói" icon="headphones_outlined" />
      <AccountTile href="/app/ho-so/giao-dien" label="Giao diện & Trợ năng" icon="light_mode_outlined" />
      <AccountTile href="/app/ho-so/lich-hoc" label="Lịch học" icon="notifications_none" />
      <AccountTile href="/app/ho-so/dong-bo" label="Đồng bộ dữ liệu" icon="sync_rounded" />
    </section>
    <section className="account-group">
      <h2>Khác</h2>
      <AccountTile href="/app/ho-so/thong-tin" label="Thông tin ứng dụng" icon="info_outline" />
      <Button variant="ghost" className="account-danger" onClick={() => void logout()}>
        <MaterialIcon name="logout" className="size-5" />{logoutLabel}
      </Button>
    </section>
  </div>;
}

/** Reads only the trial status: profile and settings are closed once the trial ends. */
function GuestProfile() {
  const { displayName } = useAppAccount();
  const desktop = useDesktopLayout();
  return <div className="account-page account-overview">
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
  const profile = useLearningPage("/api/v1/users/profile", decodeProfile);
  const settings = useLearningPage("/api/v1/users/settings", decodeAccountSettings);
  const reload = () => { profile.reload(); settings.reload(); };
  const name = profile.data?.name ?? displayName;
  return <div className="account-page account-overview">
    <LearningRefresh refresh={reload} busy={profile.busy || settings.busy} toolbar={false} />
    {(profile.busy || settings.busy) && <AccountLoading />}
    {(profile.failed || settings.failed) && <LearningError message="Chưa tải được hồ sơ. Hãy thử lại." retry={reload} />}
    <div className="account-profile-layout">
      <section className="account-identity">
        <ProfileAvatar name={name} color={settings.data?.color ?? 0} image={profile.data?.avatar} />
        <h2>{name}</h2>
        <p>{profile.data?.email ?? email}</p>
        {profile.data && <small>{profile.data.roleLabel}<span className="account-role-code"> · {profile.data.role}</span></small>}
      </section>
      <AccountGroups logoutLabel="Đăng xuất" />
    </div>
  </div>;
}
