import { headers } from "next/headers";
import { SiteFrame } from "../components/ui/site-frame";
import { publicDictionary } from "../lib/public-dictionary";
import { pageMetadata } from "../lib/site-metadata";
import { Landing } from "./landing";
import { legacyRootScript } from "./legacy-root";

export function generateMetadata() {
  return pageMetadata("/", "SignVoice – Học ngôn ngữ ký hiệu",
    "Tra cứu từ, xem cách ký hiệu và luyện tập theo nhịp của bạn với SignVoice.");
}

export default async function Home() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const [samples, total, topics] = await Promise.resolve().then(() => {
    const client = publicDictionary();
    return Promise.all([
      client.popular(3).catch(() => null),
      client.list({ limit: 1 }).then(({ pagination }) => pagination.total).catch(() => undefined),
      client.categories().then((categories) => categories.length).catch(() => undefined),
    ]);
  }).catch(() => [null, undefined, undefined] as const);
  return <>
    {/* biome-ignore lint/security/noDangerouslySetInnerHtml: The fixed script redirects before hydration and never interpolates input. */}
    <script nonce={nonce} dangerouslySetInnerHTML={{ __html: legacyRootScript }} />
    <SiteFrame current="home"><Landing samples={samples} total={total} topics={topics} /></SiteFrame>
  </>;
}
