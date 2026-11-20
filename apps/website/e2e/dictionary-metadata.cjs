const assert = require("node:assert/strict");
const { test } = require("node:test");

const site = process.env.W3_LOCAL_ORIGIN;
assert.match(site ?? "", /^http:\/\/127\.0\.0\.1:\d+$/, "Use the isolated standard local launcher");

for (const route of ["/", "/tu-dien", "/tu-dien/51a110ca1d1c70000000000a"]) {
  test(`${route} serves its meta description in the initial head`, async () => {
    const response = await fetch(site + route, {
      headers: { "User-Agent": "Mozilla/5.0 Chrome/138.0.0.0 Safari/537.36" },
    });
    assert.equal(response.status, 200);
    const html = await response.text();
    const description = /<meta name="description" content="[^"]+"\s*\/?\s*>/;
    assert.match(html, description, "The server must render a nonempty description");
    const head = html.match(/<head>([\s\S]*?)<\/head>/)?.[1] ?? "";
    assert.ok(description.test(head), "The server must render the description inside <head>");
  });
}
