import { headers } from "next/headers";
import { BrandIntro } from "../components/ui/brand-intro";
import { SiteFrame } from "../components/ui/site-frame";
import { loadLandingDictionary } from "../lib/public-dictionary";
import { pageMetadata, serializeJsonLd, websiteJsonLd } from "../lib/site-metadata";
import { Landing } from "./landing";
import { legacyRootScript } from "./legacy-root";

export function generateMetadata() {
  return pageMetadata("/", "SignVoice – Học ngôn ngữ ký hiệu",
    "Tra cứu từ, xem cách ký hiệu và luyện tập theo nhịp của bạn với SignVoice.");
}

export default async function Home() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const { samples, total, topics, greeting, observe } = await Promise.resolve()
    .then(() => loadLandingDictionary())
    .catch(() => ({ samples: null, total: undefined, topics: undefined, greeting: undefined, observe: undefined }));
  return <>
    {/* biome-ignore lint/security/noDangerouslySetInnerHtml: The fixed script redirects before hydration and never interpolates input. */}
    <script nonce={nonce} dangerouslySetInnerHTML={{ __html: legacyRootScript }} />
    {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Static schema.org WebSite JSON-LD escaped by serializeJsonLd. */}
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteJsonLd()) }} />
    <BrandIntro scope="home" />
    <SiteFrame current="home"><Landing samples={samples} total={total} topics={topics} greeting={greeting} observe={observe} /></SiteFrame>
  </>;
}
