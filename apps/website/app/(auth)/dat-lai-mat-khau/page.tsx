import type { Metadata } from "next";
import { ResetPasswordShell } from "../../../components/reset-password-shell";

export const metadata: Metadata = {
  title: "Đặt lại mật khẩu | SignVoice",
  description: "Tạo mật khẩu mới cho tài khoản SignVoice của bạn.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <ResetPasswordShell />;
}
