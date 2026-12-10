import { ActionLink } from "../../../components/ui/action-link";
import { SiteFrame } from "../../../components/ui/site-frame";
import { getLocale, getT } from "../../../lib/i18n/server";
import { localePath } from "../../../lib/i18n/types";

export default async function MissingSign() {
  const [locale, t] = await Promise.all([getLocale(), getT("dictionary")]);
  return <SiteFrame current="detail">
    <section className="wrap band">
      <h1>{t("notFoundHeading")}</h1>
      <p className="intro">{t("notFoundBody")}</p>
      <div className="actions"><ActionLink href={localePath("/tu-dien", locale)}>{t("backToDictionary")}</ActionLink></div>
    </section>
  </SiteFrame>;
}
