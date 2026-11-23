import type { ReactNode } from "react";

export const guestEntry = "/dang-nhap";
export const guestLabel = "Dùng thử tài khoản khách";

export function ActionLink({ href, children, primary = false, arrow = "→" }: {
  href: string;
  children: ReactNode;
  primary?: boolean;
  arrow?: string;
}) {
  return <a className={`button ${primary ? "primary" : "secondary"}`} href={href}>
    {children} <span aria-hidden="true">{arrow}</span>
  </a>;
}
