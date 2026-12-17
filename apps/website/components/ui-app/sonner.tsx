"use client";
import { useT } from "../../lib/i18n/client";

import { useEffect, useState } from "react";
import { Toaster as SonnerToaster, toast, type ToasterProps } from "sonner";
import { connectToaster } from "../../lib/notify";

function resolveAppTheme(): "light" | "dark" {
  if (typeof document === "undefined") return "light";
  const explicit = document.documentElement.dataset.mode ?? document.documentElement.dataset.theme;
  if (explicit === "light" || explicit === "dark") return explicit;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function AppToaster(props: ToasterProps) {
  const t = useT("app");
  const [theme, setTheme] = useState<"light" | "dark">("light");

  // Child effects run first, so Sonner is already listening when queued toasts arrive.
  useEffect(() => connectToaster((kind, message, options) => { toast[kind](message, options); }), []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => setTheme(resolveAppTheme());
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode", "data-theme"] });
    media.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", sync);
    };
  }, []);

  return (
    <SonnerToaster
      theme={theme}
      position="bottom-center"
      offset={{ bottom: 20 }}
      mobileOffset={{ bottom: 88, left: 16, right: 16 }}
      customAriaLabel={t("notifications")}
      className="app-ui-scope"
      toastOptions={{
        closeButtonAriaLabel: t("closeNotifications"),
        classNames: {
          toast: "font-sans text-sm font-medium",
          title: "font-medium",
          actionButton: "bg-primary text-primary-foreground font-semibold",
          cancelButton: "bg-muted text-muted-foreground font-semibold",
        },
      }}
      {...props}
    />
  );
}
