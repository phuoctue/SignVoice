import type { ReactNode } from "react";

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
