import type { ReactNode } from "react";
import { Arrow, type ArrowName } from "./icon";

export const guestEntry = "/dang-nhap";
export const guestLabel = "Dùng thử tài khoản khách";

export function ActionLink({ href, children, primary = false, arrow = "next" }: {
  href: string;
  children: ReactNode;
  primary?: boolean;
  arrow?: ArrowName;
}) {
  return <a className={`button ${primary ? "primary" : "secondary"}`} href={href}>
    {children} <span aria-hidden="true"><Arrow name={arrow} /></span>
  </a>;
}
