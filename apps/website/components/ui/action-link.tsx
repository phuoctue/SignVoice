import type { ReactNode } from "react";
import { Arrow, type ArrowName } from "./icon";

export const guestEntry = "/dang-nhap";
export const guestLabel = "Dùng thử tài khoản khách";
export const androidApkUrl = "https://github.com/phuoctue/SignVoice/releases/download/android-test/signvoice-test.apk";
export const androidApkLabel = "Tải ứng dụng Android";

export function ActionLink({ href, children, primary = false, arrow = "next", external = false, label }: {
  href: string;
  external?: boolean;
  label?: string;
  children: ReactNode;
  primary?: boolean;
  arrow?: ArrowName;
}) {
  return <a className={`button ${primary ? "primary" : "secondary"}`} href={href} aria-label={label}
    {...(external ? { rel: "noopener noreferrer" } : {})}>
    {children} <span aria-hidden="true"><Arrow name={arrow} /></span>
  </a>;
}
