import { useRouter } from "next/navigation";
import type { ComponentPropsWithRef } from "react";
import { signToSpeechPath } from "../lib/app-routes";

type Props = ComponentPropsWithRef<"a"> & { href: string };

export function AppLink({ href, onClick, ...props }: Props) {
  const router = useRouter();
  return <a {...props} href={href} onClick={(event) => {
    onClick?.(event);
    if (!(href === "/app" || href.startsWith("/app/")) ||
        window.location.pathname === signToSpeechPath ||
        event.currentTarget.pathname === signToSpeechPath ||
        event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey || event.currentTarget.hasAttribute("download") ||
        (props.target && props.target !== "_self")) return;
    event.preventDefault();
    router.push(href);
  }} />;
}
