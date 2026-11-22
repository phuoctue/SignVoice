import { useRouter } from "next/navigation";
import { type ComponentPropsWithRef, lazy, Suspense } from "react";

// Keep Next Link out of the initial app layout chunk to preserve public chunk hashes.
const Link = lazy(() => import("next/link"));
type Props = ComponentPropsWithRef<"a"> & { href: string };

function PendingLink({ href, onClick, ...props }: Props) {
  const router = useRouter();
  return <a {...props} href={href} onClick={(event) => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey || event.currentTarget.hasAttribute("download") ||
        (props.target && props.target !== "_self")) return;
    event.preventDefault();
    router.push(href);
  }} />;
}

export function AppLink({ href, ...props }: Props) {
  if (href === "/app" || href.startsWith("/app/")) {
    return <Suspense fallback={<PendingLink {...props} href={href} />}>
      <Link {...props} href={href} prefetch={false} />
    </Suspense>;
  }
  return <a {...props} href={href} />;
}
