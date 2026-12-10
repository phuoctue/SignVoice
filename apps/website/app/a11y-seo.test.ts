import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { appTitle } from "../lib/app-routes.ts";
import {
  canonicalOrigin,
  definedTermJsonLd,
  pageMetadata,
  robotsConfig,
  serializeJsonLd,
  siteIsIndexable,
  websiteJsonLd,
} from "../lib/site-metadata.ts";

function withEnv(vars: Record<string, string | undefined>, fn: () => void) {
  const prev = new Map<string, string | undefined>();
  for (const [k, v] of Object.entries(vars)) {
    prev.set(k, process.env[k]);
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    fn();
  } finally {
    for (const [k, v] of prev.entries()) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test("robots disallows all crawling while WEBSITE_INDEXABLE is false, and allows public routes + sitemap when enabled", () => {
  withEnv({ WEBSITE_INDEXABLE: undefined, WEBSITE_CANONICAL_ORIGIN: undefined }, () => {
    assert.equal(siteIsIndexable(), false);
    assert.equal(canonicalOrigin(), "https://signvoice.id.vn");
    const blocked = robotsConfig();
    assert.deepEqual(blocked, { rules: { userAgent: "*", disallow: "/" } });
    assert.equal("sitemap" in blocked, false);
  });

  withEnv({ WEBSITE_INDEXABLE: "false", WEBSITE_CANONICAL_ORIGIN: "https://signvoice.id.vn" }, () => {
    const blocked = robotsConfig();
    assert.deepEqual(blocked, { rules: { userAgent: "*", disallow: "/" } });
  });

  withEnv({ WEBSITE_INDEXABLE: "true", WEBSITE_CANONICAL_ORIGIN: "https://signvoice.id.vn" }, () => {
    const allowed = robotsConfig();
    assert.equal(allowed.sitemap, "https://signvoice.id.vn/sitemap.xml");
    assert.ok(!Array.isArray(allowed.rules));
    assert.equal(allowed.rules.disallow, "/");
    assert.ok(Array.isArray(allowed.rules.allow));
    assert.ok(allowed.rules.allow.includes("/$"));
    assert.ok(allowed.rules.allow.includes("/tu-dien"));
    assert.ok(allowed.rules.allow.includes("/privacy"));
    assert.ok(allowed.rules.allow.includes("/data-deletion"));
  });
});

test("pageMetadata sets canonical on signvoice.id.vn, noindex by default, Open Graph, and Twitter card", () => {
  withEnv({ WEBSITE_INDEXABLE: undefined, WEBSITE_CANONICAL_ORIGIN: undefined }, () => {
    const meta = pageMetadata("/tu-dien", "Từ điển ký hiệu | SignVoice", "Mô tả từ điển.");
    assert.equal(meta.title, "Từ điển ký hiệu | SignVoice");
    assert.equal(meta.description, "Mô tả từ điển.");
    assert.equal(String(meta.alternates?.canonical), "https://signvoice.id.vn/tu-dien");
    assert.deepEqual(meta.robots, { index: false, follow: true });
    assert.equal(meta.openGraph?.locale, "vi_VN");
    assert.equal(meta.openGraph?.siteName, "SignVoice");
    const twitter = meta.twitter as { card?: string; title?: string; description?: string; images?: URL[] } | undefined;
    assert.equal(twitter?.card, "summary_large_image");
    assert.equal(twitter?.title, "Từ điển ký hiệu | SignVoice");
    assert.equal(String(twitter?.images?.[0]), "https://signvoice.id.vn/website-assets/share.png");

    const filtered = pageMetadata("/tu-dien?search=xin", "Từ điển ký hiệu | SignVoice", "Mô tả", true);
    assert.equal(filtered.alternates, undefined);
    assert.deepEqual(filtered.robots, { index: false, follow: true });
  });

  withEnv({ WEBSITE_INDEXABLE: "true", WEBSITE_CANONICAL_ORIGIN: "https://signvoice.id.vn" }, () => {
    const meta = pageMetadata("/", "SignVoice", "Mô tả");
    assert.deepEqual(meta.robots, { index: true, follow: true });
  });

  withEnv({ WEBSITE_INDEXABLE: undefined, WEBSITE_CANONICAL_ORIGIN: "https://signvoice.id.vn" }, () => {
    const metaEn = pageMetadata("/en", "SignVoice – Learn Vietnamese Sign Language", "English description", false, "en");
    assert.equal(String(metaEn.alternates?.canonical), "https://signvoice.id.vn/en");
    assert.equal(metaEn.openGraph?.locale, "en_US");
    assert.deepEqual(metaEn.robots, { index: false, follow: true });
  });
});

test("JSON-LD builders emit valid WebSite + SearchAction and DefinedTerm schemas with XSS-safe serialization", () => {
  withEnv({ WEBSITE_CANONICAL_ORIGIN: "https://signvoice.id.vn" }, () => {
    const site = websiteJsonLd();
    assert.equal(site["@context"], "https://schema.org");
    assert.equal(site["@type"], "WebSite");
    assert.equal(site.url, "https://signvoice.id.vn");
    assert.equal(site.inLanguage, "vi");
    const action = site.potentialAction as { "@type": string; target: { urlTemplate: string }; "query-input": string };
    assert.equal(action["@type"], "SearchAction");
    assert.equal(action.target.urlTemplate, "https://signvoice.id.vn/tu-dien?search={search_term_string}");
    assert.equal(action["query-input"], "required name=search_term_string");

    const siteEn = websiteJsonLd("en");
    assert.equal(siteEn.url, "https://signvoice.id.vn/en");
    assert.equal(siteEn.inLanguage, "en");
    const actionEn = siteEn.potentialAction as { target: { urlTemplate: string } };
    assert.equal(actionEn.target.urlTemplate, "https://signvoice.id.vn/en/tu-dien?search={search_term_string}");

    const term = definedTermJsonLd({
      id: "000000000000000000000001",
      word: "Xin chào",
      description: "Lời chào thân thiện",
      categoryName: "Giao tiếp",
      imagePath: "/sign-media/test.jpg",
    });
    assert.equal(term["@type"], "DefinedTerm");
    assert.equal(term.name, "Xin chào");
    assert.equal(term.url, "https://signvoice.id.vn/tu-dien/000000000000000000000001");
    assert.equal(term.image, "https://signvoice.id.vn/sign-media/test.jpg");
    assert.equal(term.inLanguage, "vi");

    const serialized = serializeJsonLd({ danger: "</script><img onerror=1>&" });
    assert.equal(serialized.includes("</script>"), false);
    assert.equal(serialized.includes("<"), false);
    assert.deepEqual(JSON.parse(serialized), { danger: "</script><img onerror=1>&" });
  });
});

test("appTitle covers rewards and admin routes without falling back to bare SignVoice", () => {
  assert.equal(appTitle("/app/phan-thuong", true), "Phần thưởng");
  assert.equal(appTitle("/app/quan-tri/duyet-noi-dung", true), "Duyệt nội dung");
  assert.equal(appTitle("/app/quan-tri/hoc-tap", true), "Quản trị học tập");
  assert.equal(appTitle("/app/quan-tri/phan-thuong", true), "Quản trị phần thưởng");
});

test("a11y contracts remain intact on deletion dialog, rewards heading, and dictionary detail media", () => {
  const websiteDir = path.resolve(import.meta.dirname, "..");
  const deletionSrc = fs.readFileSync(path.join(websiteDir, "components/permanent-account-deletion.tsx"), "utf8");
  assert.match(deletionSrc, /aria-invalid=/);
  assert.match(deletionSrc, /aria-describedby=/);
  assert.match(deletionSrc, /id="permanent-deletion-error"/);

  const detailSrc = fs.readFileSync(path.join(websiteDir, "app/tu-dien/[id]/page.tsx"), "utf8");
  assert.match(detailSrc, /describedBy=\{videoDescribedBy\}/);
  assert.match(detailSrc, /id="entry-definition"/);
  assert.match(detailSrc, /definedTermJsonLd/);
  assert.match(detailSrc, /width=\{320\} height=\{180\}/);

  const rewardsPageSrc = fs.readFileSync(path.join(websiteDir, "app/(app)/app/phan-thuong/page.tsx"), "utf8");
  assert.match(rewardsPageSrc, /AppHeaderContent title="Phần thưởng"/);
});
