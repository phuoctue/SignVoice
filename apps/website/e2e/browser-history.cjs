const assert = require("node:assert/strict");

async function checkBrowserHistory(page, site) {
  const devtools = await page.context().newCDPSession(page);
  const currentIndex = async () => (await devtools.send("Page.getNavigationHistory")).currentIndex;
  for (const entry of ["home", "login"]) {
    await page.goto(site + "/");
    const index = await currentIndex();
    await page.locator(`a[href="/legacy-web#/${entry}"]`).first().click();
    await page.waitForURL("**/legacy-web#/login");
    await page.locator("flt-semantics-placeholder").first().waitFor({ state: "attached" });
    assert.equal(await currentIndex(), index + 1,
      `Flutter ${entry} should add only one browser history entry`);
    await page.goBack();
    await page.waitForURL(site + "/");
    assert.equal(await currentIndex(), index);
    await page.locator(".hero h1").waitFor();
  }
  await page.locator(".mast a[href='/tu-dien']").click();
  await page.waitForURL(site + "/tu-dien");
  const entry = page.locator(".entry h3 a").first();
  const href = await entry.getAttribute("href");
  await entry.click();
  await page.waitForURL(site + href);
  await page.goBack();
  await page.waitForURL(site + "/tu-dien");
  await entry.waitFor();
}

module.exports = { checkBrowserHistory };
