import type { ReactNode } from "react";
import { AdminShell } from "./admin-shell";
import { AdminProvider } from "../../../../lib/i18n/admin-client";
import { getLocale } from "../../../../lib/i18n/server";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const messages = (await import(`../../../../messages/${locale}/admin.ts`)).default;
	return <AdminProvider messages={messages}><AdminShell>{children}</AdminShell></AdminProvider>;
}
