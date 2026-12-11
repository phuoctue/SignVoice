// NEXT-PORT-9: study reminder (Lịch học) and app info (Thông tin ứng dụng) with intercepted API fixtures.
// Runs against a Next.js dev listener with intercepted API fixtures and captures AFTER screenshots.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const { createServer } = require("node:http");
const path = require("node:path");

const root = path.resolve(__dirname, "../../..");
const defaultPlaywright =
	"C:/Users/Phuoc Tue/AppData/Local/npm-cache/_npx/31e32ef8478fbf80/node_modules/playwright";
const playwrightPath =
	process.env.W3_PLAYWRIGHT ||
	(fs.existsSync(defaultPlaywright) ? defaultPlaywright : "playwright");
const { chromium } = require(playwrightPath);
const defaultChrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const chrome =
	process.env.W3_CHROME ||
	(fs.existsSync(defaultChrome) ? defaultChrome : undefined);
const imageDir =
	process.env.PORT9_IMAGE_DIR || "E:/WorkSpace/SignVoice/Image";

const adminId = "51a110ca1d1c700000000001";
const staffId = "51a110ca1d1c700000000002";
const userId = "51a110ca1d1c700000000003";
const guestId = "51a110ca1d1c700000000004";
const roleAdminId = "51a110ca1d1c700000000011";
const roleStaffId = "51a110ca1d1c700000000012";
const roleEditorId = "51a110ca1d1c700000000013";
const catId1 = "51a110ca1d1c700000000021";
const catId2 = "51a110ca1d1c700000000022";
const dictId1 = "51a110ca1d1c700000000031";
const dictId2 = "51a110ca1d1c700000000032";
const dictId3 = "51a110ca1d1c700000000033";
const sessionId1 = "51a110ca1d1c700000000041";
const sessionId2 = "51a110ca1d1c700000000042";
const colId1 = "51a110ca1d1c700000000051";
const colId2 = "51a110ca1d1c700000000052";
const reportId1 = "51a110ca1d1c700000000061";
const histId1 = "51a110ca1d1c700000000071";

function findFreePort() {
	return new Promise((resolve, reject) => {
		const srv = createServer();
		srv.listen(0, "127.0.0.1", () => {
			const { port } = srv.address();
			srv.close((err) => (err ? reject(err) : resolve(port)));
		});
		srv.on("error", reject);
	});
}

async function waitFor(url) {
	for (let attempt = 0; attempt < 60; attempt++) {
		try {
			const res = await fetch(url);
			if (res.ok || res.status < 500) return;
		} catch {
			/* starting */
		}
		await new Promise((resolve) => setTimeout(resolve, 350));
	}
	throw new Error(`Next listener did not become ready: ${url}`);
}

async function checkContrast(page) {
	const failures = await page.evaluate(() => {
		const canvas = document.createElement("canvas").getContext("2d");
		function rgba(color) {
			canvas.clearRect(0, 0, 1, 1);
			canvas.fillStyle = color;
			canvas.fillRect(0, 0, 1, 1);
			return Array.from(canvas.getImageData(0, 0, 1, 1).data);
		}
		function luminance(r, g, b) {
			const lin = [r, g, b]
				.map((c) => c / 255)
				.map((v) =>
					v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
				);
			return lin[0] * 0.2126 + lin[1] * 0.7152 + lin[2] * 0.0722;
		}
		function bgOf(el) {
			let node = el;
			const layers = [];
			while (node) {
				const [r, g, b, a] = rgba(getComputedStyle(node).backgroundColor);
				if (a > 0) layers.push([r, g, b, a / 255]);
				if (a === 255) break;
				node = node.parentElement;
			}
			let out = [255, 255, 255];
			for (const [r, g, b, a] of layers.reverse()) {
				out = [
					Math.round(r * a + out[0] * (1 - a)),
					Math.round(g * a + out[1] * (1 - a)),
					Math.round(b * a + out[2] * (1 - a)),
				];
			}
			return out;
		}
		const bad = [];
		for (const rootEl of document.querySelectorAll("main, [role=dialog]")) {
			const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
			for (let node = walker.nextNode(); node; node = walker.nextNode()) {
				const el = node.parentElement;
				const text = node.textContent.trim();
				if (
					!text ||
					!el ||
					el.closest(
						"script, style, option, svg, [hidden], [aria-hidden=true], :disabled, [aria-disabled=true], [inert]",
					)
				)
					continue;
				const range = document.createRange();
				range.selectNodeContents(node);
				if (!range.getClientRects().length) continue;
				const style = getComputedStyle(el);
				if (style.visibility !== "visible" || Number(style.opacity) < 1)
					continue;
				const [fr, fg, fb] = rgba(style.color);
				const [br, bg, bb] = bgOf(el);
				const l1 = luminance(fr, fg, fb);
				const l2 = luminance(br, bg, bb);
				const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
				const size = parseFloat(style.fontSize);
				const min =
					size >= 24 || (size >= 18.67 && Number(style.fontWeight) >= 700)
						? 3
						: 4.5;
				if (ratio < min) {
					bad.push({
						text: text.slice(0, 40),
						ratio: Number(ratio.toFixed(2)),
						min,
					});
				}
			}
		}
		return bad;
	});
	assert.deepEqual(
		failures,
		[],
		`WCAG AA contrast failed: ${JSON.stringify(failures)}`,
	);
}


const user = { _id: userId, id: userId, displayName: "Học viên QA", email: "qa-user@signvoice.test", role: "USER", isGuest: false, accountType: "LOCAL" };

async function newPage(browser, site, settings, { viewport, colorScheme }) {
	const context = await browser.newContext({ viewport, colorScheme, reducedMotion: "reduce" });
	await context.addInitScript(({ uid }) => {
		if (!sessionStorage.getItem("p9")) {
			localStorage.setItem("flutter.user_id", JSON.stringify(uid));
			localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
			sessionStorage.setItem("p9", "1");
		}
	}, { uid: userId });
	const patches = [];
	await context.route("**/api/v1/**", async (route) => {
		const req = route.request();
		const p = new URL(req.url()).pathname.slice(7);
		const ok = (data, status = 200) => route.fulfill({ status, json: { success: true, data } });
		if (p === "/auth/refresh") return ok({ accessToken: "fixture-port9-token" });
		if (p === "/auth/me" || p === "/users/profile") return ok(user);
		if (p === "/users/settings" && req.method() === "GET") return ok(settings.state);
		if (p === "/users/settings" && req.method() === "PATCH") {
			if (settings.fail) return route.fulfill({ status: 500, json: { success: false, error: { code: "X", message: "X" } } });
			patches.push(req.postDataJSON());
			Object.assign(settings.state, req.postDataJSON());
			return ok(settings.state);
		}
		return ok([]);
	});
	const page = await context.newPage();
	if (process.env.PORT9_DEBUG) {
		page.on("console", (m) => console.log("[console]", m.text().slice(0, 200)));
		page.on("request", (r) => /api\/v1|legacy/.test(r.url()) && console.log("[req]", r.method(), r.url()));
	}
	return { context, page, patches };
}

async function run() {
	fs.mkdirSync(imageDir, { recursive: true });
	const nextPort = process.env.PORT9_ORIGIN ? 0 : await findFreePort();
	const site = process.env.PORT9_ORIGIN || `http://127.0.0.1:${nextPort}`;
	const nextBin = require.resolve(path.join(root, "node_modules/next/dist/bin/next"));
	const cleanEnv = { ...process.env };
	delete cleanEnv.TURBOPACK_DEV;
	delete cleanEnv.TURBOPACK_BUILD;
	const next = process.env.PORT9_ORIGIN ? undefined : spawn(process.execPath, [nextBin, "dev", "--hostname", "127.0.0.1", "--port", String(nextPort)], {
		cwd: path.join(root, "apps/website"), stdio: "inherit", windowsHide: true,
		env: { ...cleanEnv, NODE_ENV: "development", API_INTERNAL_ORIGIN: site, WEBSITE_CANONICAL_ORIGIN: site, WEBSITE_INDEXABLE: "false" },
	});
	let browser;
	try {
		await waitFor(`${site}/health`);
		browser = await chromium.launch({ headless: true, executablePath: chrome });
		const views = [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]];
		for (const colorScheme of ["light", "dark"]) {
			for (const [name, viewport] of views) {
				const settings = { state: { studyReminder: { enabled: false, hour: 19, minute: 0, weekdays: [1, 2, 3, 4, 5, 6, 7], timezone: "Asia/Ho_Chi_Minh" }, notificationsEnabled: true } };
				const { context, page, patches } = await newPage(browser, site, settings, { viewport, colorScheme });
				await page.goto(`${site}/app/ho-so/lich-hoc`);
				await page.getByRole("switch", { name: /Nhắc học theo lịch/ }).waitFor();
				if (name === "desktop") {
					assert.equal(await page.getByRole("heading", { name: "Lịch nhắc học", exact: true }).count(), 1);
				}
				assert.equal(await page.getByText("Lịch được đồng bộ theo tài khoản").count(), 0);
				// Full-page captures resize the viewport, which swaps the shell layout and remounts the form: take them only before editing.
				assert.equal(await page.locator("#reminder-time").isDisabled(), true);
				await checkContrast(page);
				await page.screenshot({ path: path.join(imageDir, `NEXT-PORT-9B-lich-hoc-${name}-${colorScheme}-off.png`), fullPage: true });
				await page.getByRole("switch", { name: /Nhắc học theo lịch/ }).check();
				await page.locator("#reminder-time").fill("07:30");
				for (const day of [1, 2, 3, 4, 5, 6, 7]) await page.locator(".account-day-grid").getByRole("button").nth(day - 1).click();
				await page.getByRole("button", { name: /Lưu cài đặt/ }).click();
				await page.getByRole("alert").filter({ hasText: "Chọn ít nhất một ngày học." }).waitFor();
				assert.equal(patches.length, 0);
				await page.screenshot({ path: path.join(imageDir, `NEXT-PORT-9B-lich-hoc-${name}-${colorScheme}-error.png`), fullPage: false });
				for (const day of [1, 3, 7]) await page.locator(".account-day-grid").getByRole("button").nth(day - 1).click();
				await page.getByText("Bạn có thay đổi chưa lưu").waitFor();
				await page.getByRole("button", { name: /Lưu cài đặt/ }).click();
				await page.getByRole("alert").filter({ hasText: "Chọn giờ học trong khoảng 08:00–21:59." }).waitFor();
				assert.equal(patches.length, 0);
				await page.getByText("Bạn có thay đổi chưa lưu").waitFor();
				await page.locator("#reminder-time").fill("08:30");
				await page.getByRole("button", { name: /Lưu cài đặt/ }).click();
				await page.getByText("Bạn có thay đổi chưa lưu").waitFor({ state: "detached" });
				assert.equal(patches.length, 1);
				const sent = patches[0].studyReminder;
				assert.deepEqual([sent.enabled, sent.hour, sent.minute, sent.weekdays], [true, 8, 30, [1, 3, 7]]);
				await page.screenshot({ path: path.join(imageDir, `NEXT-PORT-9B-lich-hoc-${name}-${colorScheme}-saved.png`), fullPage: false });
				await context.close();

				const about = await newPage(browser, site, { state: {} }, { viewport, colorScheme });
				await about.page.goto(`${site}/app/ho-so/thong-tin`);
				await about.page.getByText("Phiên bản 1.0.0").waitFor();
				await checkContrast(about.page);
				await about.page.screenshot({ path: path.join(imageDir, `NEXT-PORT-9B-thong-tin-${name}-${colorScheme}.png`), fullPage: true });
				await about.page.getByRole("button", { name: /Điều khoản sử dụng/ }).click();
				await about.page.getByRole("dialog").waitFor();
				await about.page.keyboard.press("Escape");
				await about.page.getByRole("dialog").waitFor({ state: "detached" });
				await about.context.close();
			}
		}
		// save failure
		const failing = { state: { studyReminder: { enabled: true, hour: 8, minute: 0, weekdays: [1], timezone: "Asia/Ho_Chi_Minh" } }, fail: true };
		const { page, context } = await newPage(browser, site, failing, { viewport: views[0][1], colorScheme: "light" });
		await page.goto(`${site}/app/ho-so/lich-hoc`);
		await page.locator(".account-day-grid").getByRole("button").nth(1).click();
		await page.getByRole("button", { name: /Lưu cài đặt/ }).click();
		await page.getByRole("alert").filter({ hasText: "Chưa lưu được" }).waitFor();
		await context.close();
		console.log("NEXT-PORT-9 e2e passed");
	} finally {
		await browser?.close();
		if (next) { next.kill(); }
	}
}

run().catch((error) => { console.error(error); process.exit(1); });
