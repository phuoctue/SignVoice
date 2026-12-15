import { BrandIntro } from "../../../components/ui/brand-intro";
import { getLocale, getT } from "../../../lib/i18n/server";
import { authMetadata, type AuthPageProps, renderAuthPage } from "../auth-page";

export function generateMetadata() {
  return authMetadata("login");
}

export default async function Page(props: AuthPageProps) {
  const [locale, t, tLanding] = await Promise.all([
    getLocale(),
    getT("auth"),
    getT("landing"),
  ]);
  const handoffCopy = {
    greeting: t("handoffGreeting"),
    greetingNamed: t("handoffGreetingNamed", { name: "{name}" }),
    status: t("handoffStatus"),
  };
  const tagline = {
    lead: locale === "vi" ? `${tLanding("heroLine1")},` : tLanding("heroLine1"),
    accent: tLanding("heroLine2"),
  };
  return <>
    <BrandIntro scope="login" handoffCopy={handoffCopy} tagline={tagline} />
    {await renderAuthPage("login", props)}
  </>;
}
