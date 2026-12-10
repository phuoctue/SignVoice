import type { ReactNode } from "react";
import { DisplaySettings, SiteNavigation } from "./site-navigation";
import { getLocale, getT } from "../../lib/i18n/server";
import { localePath, type Locale } from "../../lib/i18n/types";

function Brand({ locale }: { locale: Locale }) {
  return <a className="brand" href={localePath("/", locale)}>
    {/* biome-ignore lint/performance/noImgElement: A tiny local SVG already fits its delivery format. */}
    <img src="/website-assets/signvoice-mark.svg" width={38} height={38} alt="" /><span>SignVoice</span>
  </a>;
}

export async function SiteFrame({ children, current, mainId = "noi-dung" }: {
  children: ReactNode; current?: "home" | "dictionary" | "detail"; mainId?: string;
}) {
  const locale = await getLocale();
  const t = await getT("shell");
  const href = (path: string) => localePath(path, locale);
  return <>
    <a className="skip" href={`#${mainId}`}>{t("skipContent")}</a>
    <header className="site-header">
      <div className="wrap mast">
        <Brand locale={locale} />
        <SiteNavigation current={current} />
        <div className="mast-actions">
          <DisplaySettings />
          <a className="mast-login" href={href("/dang-nhap")}>{t("login")}</a>
        </div>
      </div>
    </header>
    <main id={mainId} tabIndex={-1}>{children}</main>
    <footer className="site-footer">
      <div className="wrap footer-inner">
        <div className="footer-brand">
          <Brand locale={locale} />
          <p>{t("footerDescription")}</p>
        </div>
        <nav className="footer-links" aria-label={t("footerLinks")}>
          <div>
            <h2>{t("explore")}</h2>
            <a href={href("/tu-dien")}>{t("signDictionary")}</a>
            <a href={href("/#cach-bat-dau")}>{t("gettingStarted")}</a>
            <a href={href("/dang-ky")}>{t("register")}</a>
          </div>
          <div>
            <h2>{t("supportData")}</h2>
            <a href={href("/#hoi-dap")}>{t("frequentlyAsked")}</a>
            <a href={href("/privacy")}>{t("privacyContact")}</a>
            <a href={href("/data-deletion")}>{t("dataDeletion")}</a>
          </div>
        </nav>
      </div>
      <div className="wrap footer-bottom">
        <p>{t("tagline")}</p>
        <p className="footer-sources">{t("videoSources")}</p>
      </div>
    </footer>
  </>;
}
