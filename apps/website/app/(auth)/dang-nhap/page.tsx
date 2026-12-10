import { BrandIntro } from "../../../components/ui/brand-intro";
import { getT } from "../../../lib/i18n/server";
import { authMetadata, type AuthPageProps, renderAuthPage } from "../auth-page";

export function generateMetadata() {
  return authMetadata("login");
}

export default async function Page(props: AuthPageProps) {
  const t = await getT("auth");
  const handoffCopy = {
    greeting: t("handoffGreeting"),
    greetingNamed: t("handoffGreetingNamed", { name: "{name}" }),
    status: t("handoffStatus"),
  };
  return <>
    <BrandIntro scope="login" handoffCopy={handoffCopy} />
    {await renderAuthPage("login", props)}
  </>;
}
