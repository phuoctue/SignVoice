import type { ReactNode } from "react";
import { getAdminMessages, getLocale } from "../../../../lib/i18n/server";
import { AdminMessagesProvider } from "./admin-messages";
import { AdminShell } from "./admin-shell";

export default async function AdminLayout({ children }: { children: ReactNode }) {
	const messages = await getAdminMessages(await getLocale());
	return (
		<AdminMessagesProvider messages={messages}>
			<AdminShell>{children}</AdminShell>
		</AdminMessagesProvider>
	);
}
