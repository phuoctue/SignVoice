"use client";

import { NextIntlClientProvider, useLocale, useMessages } from "next-intl";
import type { ReactNode } from "react";
import type admin from "../../../../messages/vi/admin";

/** Adds the admin catalog to the messages already supplied by the signed-in layout. */
export function AdminMessagesProvider({
	messages,
	children,
}: {
	messages: typeof admin;
	children: ReactNode;
}) {
	const parent = useMessages();
	const locale = useLocale();
	return (
		<NextIntlClientProvider
			locale={locale}
			messages={{ ...parent, admin: messages } as never}
			timeZone="Asia/Ho_Chi_Minh"
		>
			{children}
		</NextIntlClientProvider>
	);
}
