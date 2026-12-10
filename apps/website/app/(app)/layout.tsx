import type { Metadata } from "next";
import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { getAppMessages, getLocale, getMessages } from "../../lib/i18n/server";
import { AppSessionGuard } from "../../components/app-session-guard";
import { LazyToaster } from "../../components/ui-app/lazy-toaster";
import "./app-ui.css";

export const metadata: Metadata = {
  description: "Không gian học tập, luyện tập và quản trị ngôn ngữ ký hiệu Việt Nam trên SignVoice.",
  robots: { index: false, follow: false },
};

export default async function LearningLayout({ children }: { children: ReactNode }) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);
  const appMessages = await getAppMessages(locale);
  return (
    <NextIntlClientProvider locale={locale} messages={{ shell: messages.shell, ...appMessages }} timeZone="Asia/Ho_Chi_Minh">
      <AppSessionGuard>{children}</AppSessionGuard>
      <LazyToaster />
    </NextIntlClientProvider>
  );
}
