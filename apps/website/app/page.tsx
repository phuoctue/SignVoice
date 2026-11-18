import { headers } from "next/headers";
import { legacyRootScript } from "./legacy-root";

export default async function Home() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  // biome-ignore lint/security/noDangerouslySetInnerHtml: The fixed script redirects before hydration and never interpolates input.
  return <script nonce={nonce} dangerouslySetInnerHTML={{ __html: legacyRootScript }} />;
}
