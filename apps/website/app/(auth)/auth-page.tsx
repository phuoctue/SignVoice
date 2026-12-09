import type { Metadata } from "next";
import { authNotice, type AuthMode, safeReturn } from "../../lib/auth-rules";
import { AuthShell } from "../../components/auth-shell";

export type AuthPageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const descriptions: Record<string, string> = {
  "Đăng nhập": "Đăng nhập tài khoản SignVoice để tiếp tục học và giao tiếp bằng ngôn ngữ ký hiệu Việt Nam.",
  "Tạo tài khoản": "Tạo tài khoản SignVoice để lưu tiến độ học, bộ sưu tập và luyện tập ngôn ngữ ký hiệu.",
  "Quên mật khẩu": "Yêu cầu liên kết đặt lại mật khẩu cho tài khoản SignVoice của bạn.",
};

export function authMetadata(title: string): Metadata {
  return {
    title: `${title} | SignVoice`,
    description: descriptions[title] ?? "Tài khoản SignVoice – Học ngôn ngữ ký hiệu Việt Nam.",
    robots: { index: false, follow: false },
  };
}

export async function renderAuthPage(mode: AuthMode, { searchParams }: AuthPageProps) {
  const params = await searchParams;
  const returnTo = safeReturn(params.returnTo);
  const oauthResult = mode === "login" && typeof params.oauth === "string" ? params.oauth : undefined;
  return <AuthShell initialMode={mode} returnTo={returnTo} oauthResult={oauthResult}
    initialNotice={mode === "login" ? authNotice(params.reason) : undefined} />;
}
