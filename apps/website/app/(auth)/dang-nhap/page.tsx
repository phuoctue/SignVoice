import { BrandIntro } from "../../../components/ui/brand-intro";
import { getT } from "../../../lib/i18n/server";
import { authMetadata, type AuthPageProps, renderAuthPage } from "../auth-page";

export function generateMetadata() {
  return authMetadata("login");
}

export default async function Page(props: AuthPageProps) {
  const [t, tLanding] = await Promise.all([
    getT("auth"),
    getT("landing"),
  ]);
  const handoffCopy = {
    greeting: t("handoffGreeting"),
    greetingNamed: t("handoffGreetingNamed", { name: "{name}" }),
    status: t("handoffStatus"),
  };
  const tagline = {
    lead: tLanding("introTaglineLead"),
    accent: tLanding("introTaglineAccent"),
  };
  return <>
    <BrandIntro scope="login" handoffCopy={handoffCopy} tagline={tagline} />
    {await renderAuthPage("login", props)}
  </>;
}
