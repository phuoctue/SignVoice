import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { localePath, unprefixedPath } from "../lib/i18n/types";
import type { ComponentPropsWithRef } from "react";
import { signToSpeechPath } from "../lib/app-routes";

type Props = ComponentPropsWithRef<"a"> & { href: string };

export function AppLink({ href, onClick, ...props }: Props) {
  const router = useRouter();
  const locale = useLocale();
  const targetHref = /^\/(?:en\/)?app(?:\/|[?#]|$)/.test(href) || /^\/(?:en\/)?(?:privacy|data-deletion|terms)(?:[?#]|$)/.test(href) ? localePath(href, locale) : href;
  return <a {...props} href={targetHref} onClick={(event) => {
    onClick?.(event);
    if (!(href === "/app" || href.startsWith("/app/")) ||
        event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey || event.currentTarget.hasAttribute("download") ||
        (props.target && props.target !== "_self")) return;
    event.preventDefault();
    if (unprefixedPath(window.location.pathname) === signToSpeechPath && event.currentTarget.pathname !== window.location.pathname) {
      window.dispatchEvent(new Event("signvoice:leave-camera"));
    }
    router.push(targetHref);
  }} />;
}
