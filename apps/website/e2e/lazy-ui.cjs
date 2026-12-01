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
		const errors = [];
		page.on("pageerror", (error) => errors.push(error.message));
		const scripts = [];
		page.on("response", (response) => {
			if (
				response.url().includes("/_next/static/") &&
				response.url().endsWith(".js")
			)
				scripts.push(response.text().catch(() => ""));
		});
		await page.goto(
			(process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3477") + "/app",
		);
		await page.getByTestId("home-review-card").waitFor();
		await page.waitForTimeout(4200);
		assert.equal(
			(await Promise.all(scripts)).some((source) =>
				source.includes("data-sonner-toaster"),
			),
			false,
			"Idle pages do not download the toast library",
		);
		await page.getByTestId("app-account-menu").focus();
		await page.keyboard.press("Enter");
		await page.getByRole("menu").waitFor();
		await page.keyboard.press("Escape");
		await page.reload();
		await page.getByTestId("app-account-menu").click();
		await page.getByRole("menu").waitFor();
		await page.keyboard.press("Escape");
		await page.evaluate(() => window.dispatchEvent(new Event("offline")));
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
		assert.deepEqual(
			errors,
			[],
			"No uncaught errors while loading deferred UI",
		);
		console.log(
			"PASS lazy UI: pointer/keyboard menu on first intent; first queued toast in a polite live region; no idle toast hydration",
		);
	} finally {
		await browser.close();
	}
})().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
