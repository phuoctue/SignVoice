const assert = require("node:assert/strict");
const { fixtures } = require("./web-performance.cjs");
const fs = require("node:fs"),
	path = require("node:path"),
	os = require("node:os");
const cache = path.join(os.homedir(), "AppData/Local/npm-cache/_npx");
const modulePath =
	process.env.W3_PLAYWRIGHT ||
	fs
		.readdirSync(cache)
		.map((x) => path.join(cache, x, "node_modules/playwright"))
		.find((x) => fs.existsSync(x));
const { chromium } = require(modulePath);
(async () => {
	const browser = await chromium.launch({
		headless: true,
		executablePath:
			process.env.W3_CHROME ||
			"C:/Program Files/Google/Chrome/Application/chrome.exe",
	});
	try {
		const context = await browser.newContext({
			viewport: { width: 1440, height: 900 },
		});
		await fixtures(context);
		const page = await context.newPage();
		page.setDefaultTimeout(10000);
		const errors = [];
		page.on("pageerror", (error) => errors.push(error.message));
		await page.goto(
			(process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3477") + "/app",
		);
		await page.getByTestId("home-review-card").waitFor();
		await page.waitForTimeout(4200);
		await page.getByTestId("app-account-menu").focus();
		await page.keyboard.press("Enter");
		await page.getByRole("menu").waitFor();
		await page.keyboard.press("Escape");
		await page.reload();
		await page.getByTestId("app-account-menu").click();
		await page.getByRole("menu").waitFor();
		await page.keyboard.press("Escape");
		await page.waitForTimeout(4200);
		await context.setOffline(true);
		assert.equal(await page.evaluate(() => navigator.onLine), false);
		await page.locator("[data-sonner-toast]").first().waitFor();
		assert.equal(
			await page
				.locator("[data-sonner-toast]")
				.first()
				.evaluate((element) =>
					element.closest("[aria-live]")?.getAttribute("aria-live"),
				),
			"polite",
		);
		await context.setOffline(false);
		const origin = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3477";
		await page.goto(origin + "/app/tu-dien");
		await page.getByRole("searchbox").fill("Chao");
		await page.waitForTimeout(400);
		const panel = page.locator(".hub-tree-panel").first();
		for (const [before, after] of [[6, 18], [18, 22]]) {
			assert.equal(await panel.getByTestId("hub-tree-child").count(), before);
			await panel.getByRole("button", { name: /Xem thêm/ }).focus();
			await page.keyboard.press("Enter");
			await panel.getByTestId("hub-tree-child").nth(after - 1).waitFor();
			assert.equal(await panel.getByTestId("hub-tree-child").nth(before)
				.evaluate((element) => document.activeElement === element), true,
				"Group reveal focuses the first new link, including the final batch");
		}
		assert.equal(await panel.getByRole("button", { name: /Xem thêm/ }).count(), 0);
		await page.goto(origin + "/app/tu-dien/chu-de/0000000000000000000003e8");
		await page.getByRole("searchbox").fill("Chao");
		await page.waitForTimeout(400);
		assert.equal(await page.getByTestId("learn-child-card").count(), 12);
		await page.getByRole("button", { name: /Xem thêm/ }).focus();
		await page.keyboard.press("Enter");
		await page.getByTestId("learn-child-card").nth(21).waitFor();
		assert.equal(await page.getByTestId("learn-child-card").nth(12)
			.evaluate((element) => document.activeElement === element), true,
			"Parent final reveal focuses the first new link after removing the trigger");
		assert.equal(await page.getByRole("button", { name: /Xem thêm/ }).count(), 0);
		assert.deepEqual(
			errors,
			[],
			"No uncaught errors while loading deferred UI",
		);
		console.log(
			"PASS lazy UI: pointer/keyboard menu; real offline toast in a polite live region; filtered reveal focus including final batches",
		);
	} finally {
		await browser.close();
	}
})().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
