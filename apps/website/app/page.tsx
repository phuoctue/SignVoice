import { headers } from "next/headers";
import { BrandIntro } from "../components/ui/brand-intro";
import { SiteFrame } from "../components/ui/site-frame";
import { getLocale, getT } from "../lib/i18n/server";
import { localePath } from "../lib/i18n/types";
import { loadLandingDictionary } from "../lib/public-dictionary";
import { pageMetadata, serializeJsonLd, websiteJsonLd } from "../lib/site-metadata";
import { Landing } from "./landing";
import { legacyRootScript } from "./legacy-root";

export async function generateMetadata() {
  const locale = await getLocale();
  const t = await getT("landing");
  return pageMetadata(localePath("/", locale), t("metaTitle"), t("metaDescription"), false, locale);
}

export default async function Home() {
  const [nonce, locale, t] = await Promise.all([
    headers().then((h) => h.get("x-nonce") ?? undefined),
    getLocale(),
    getT("landing"),
  ]);
  const tagline = {
    lead: locale === "vi" ? `${t("heroLine1")},` : t("heroLine1"),
    accent: t("heroLine2"),
  };
  const { samples, total, topics, greeting, observe } = await Promise.resolve()
    .then(() => loadLandingDictionary())
    .catch(() => ({ samples: null, total: undefined, topics: undefined, greeting: undefined, observe: undefined }));
  return <>
    {/* biome-ignore lint/security/noDangerouslySetInnerHtml: The fixed script redirects before hydration and never interpolates input. */}
    <script nonce={nonce} dangerouslySetInnerHTML={{ __html: legacyRootScript }} />
    {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Static schema.org WebSite JSON-LD escaped by serializeJsonLd. */}
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteJsonLd(locale)) }} />
    <BrandIntro scope="home" tagline={tagline} />
    <SiteFrame current="home"><Landing samples={samples} total={total} topics={topics} greeting={greeting} observe={observe} /></SiteFrame>
  </>;
}
