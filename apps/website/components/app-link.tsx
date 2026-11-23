import { useRouter } from "next/navigation";
import type { ComponentPropsWithRef } from "react";

type Props = ComponentPropsWithRef<"a"> & { href: string };

export function AppLink({ href, onClick, ...props }: Props) {
  const router = useRouter();
  return <a {...props} href={href} onClick={(event) => {
    onClick?.(event);
    if (!(href === "/app" || href.startsWith("/app/")) ||
        event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey || event.currentTarget.hasAttribute("download") ||
        (props.target && props.target !== "_self")) return;
    event.preventDefault();
    router.push(href);
  }} />;
}
