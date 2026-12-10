"use client";

import { useRouter } from "../../../../lib/i18n/app-navigation";
import { useEffect } from "react";
import { profileRoute } from "../../../../lib/app-routes";

/** Old settings routes stay valid: they open the single settings page with that section selected. */
export function SettingsRedirect({ section }: { section: string }) {
  const router = useRouter();
  useEffect(() => { router.replace(`${profileRoute.next}?muc=${section}`); }, [router, section]);
  return null;
}
