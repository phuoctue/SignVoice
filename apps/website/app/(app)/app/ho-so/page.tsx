"use client";

import { Pencil, Shield } from "lucide-react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { Button } from "../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { privacyPath, profileEditPath } from "../../../../lib/app-routes";
import { LearningError, LearningRefresh } from "../tu-dien/learn-controls";
import { useLearningPage } from "../tu-dien/use-learning-page";
import { AccountLoading, AccountTile, decodeAccountSettings, decodeProfile, ProfileAvatar } from "./account-ui";

export default function ProfilePage() {
  const { displayName, email, logout } = useAppAccount();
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
      <div className="account-groups">
        <section className="account-group">
          <h2>Tài khoản</h2>
          <AccountTile href={profileEditPath} label="Chỉnh sửa hồ sơ" icon={Pencil} />
          <AccountTile href={privacyPath} label="Quyền riêng tư" icon={Shield} />
        </section>
        <section className="account-group">
          <h2>Ứng dụng</h2>
          <AccountTile href="/app/ho-so/giong-doc" label="Cài đặt giọng nói" icon="headphones_outlined" />
          <AccountTile href="/app/ho-so/giao-dien" label="Giao diện & Trợ năng" icon="light_mode_outlined" />
          <AccountTile href="/legacy-web#/study-reminder" label="Lịch học" icon="notifications_none" />
          <AccountTile href="/app/ho-so/dong-bo" label="Đồng bộ dữ liệu" icon="sync_rounded" />
        </section>
        <section className="account-group">
          <h2>Khác</h2>
          <AccountTile href="/legacy-web#/S31" label="Thông tin ứng dụng" icon="info_outline" />
          <Button variant="ghost" className="account-danger" onClick={() => void logout()}>
            <MaterialIcon name="logout" className="size-5" />Đăng xuất
          </Button>
        </section>
      </div>
    </div>
  </div>;
}
