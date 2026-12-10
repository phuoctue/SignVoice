import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { DisplaySettings } from "../../components/ui/site-navigation";
import "./auth.css";
import { getLocale, getMessages, getT } from "../../lib/i18n/server";
import { localePath } from "../../lib/i18n/types";

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const [locale, messages, t] = await Promise.all([getLocale(), getMessages(), getT("shell")]);
  const href = (path: string) => localePath(path, locale);
  return (
    <NextIntlClientProvider locale={locale} messages={{ shell: messages.shell, auth: messages.auth }} timeZone="Asia/Ho_Chi_Minh">
      <div className="auth-viewport">
        <div className="auth-backdrop-glow" aria-hidden="true" />
        <a className="skip" href="#noi-dung">{t("skipContent")}</a>
        <header className="site-header auth-header">
          <div className="wrap mast">
            <a className="brand" href={href("/")}>
              {/* biome-ignore lint/performance/noImgElement: A tiny local SVG already fits its delivery format. */}
              <img src="/website-assets/signvoice-mark.svg" width={38} height={38} alt="" />
              <span>SignVoice</span>
            </a>
            <div className="mast-actions">
              <a className="auth-nav-link" href={href("/tu-dien")}>{t("dictionary")}</a>
              <DisplaySettings />
            </div>
          </div>
        </header>
        {children}
        <footer className="auth-footer">
          <div className="wrap auth-footer-inner">
            <div className="auth-footer-copy">
              <span>{t("tagline")}</span>
              <p className="footer-sources">{t("videoSources")}</p>
            </div>
            <nav className="auth-footer-links" aria-label={t("supportLinks")}>
              <a href={href("/tu-dien")}>{t("dictionary")}</a>
              <a href={href("/privacy")}>{t("privacy")}</a>
              <a href={href("/data-deletion")}>{t("dataDeletion")}</a>
            </nav>
          </div>
        </footer>
      </div>
    </NextIntlClientProvider>
  );
}
