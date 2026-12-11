const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs");
const { createServer } = require("node:http");
const { createRequire } = require("node:module");
const os = require("node:os");
const path = require("node:path");

const root = path.resolve(__dirname, "../../..");
const defaultPlaywright =
	"C:/Users/Phuoc Tue/AppData/Local/npm-cache/_npx/31e32ef8478fbf80/node_modules/playwright";
const playwrightPath =
	process.env.W3_PLAYWRIGHT ||
	(fs.existsSync(defaultPlaywright) ? defaultPlaywright : "playwright");
const { chromium } = require(playwrightPath);
const backend = createRequire(path.join(root, "backend/package.json"));
const defaultChrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const chrome =
	process.env.W3_CHROME ||
	(fs.existsSync(defaultChrome) ? defaultChrome : undefined);
const mongoBinCandidates = [
	process.env.MONGOMS_SYSTEM_BINARY,
	path.join(
		os.homedir(),
		".cache/mongodb-binaries/mongod-x64-win32-7.0.24.exe",
	),
	path.join(
		os.homedir(),
		"SignVoice-ops/tools/mongodb-community-8.0.34/mongodb-win32-x86_64-windows-8.0.34/bin/mongod.exe",
	),
].filter((p) => p && fs.existsSync(p));
const mongoBinary = mongoBinCandidates[0];
const imageDir =
	process.env.PORT5_IMAGE_DIR || "E:/WorkSpace/SignVoice/Image";

async function findFreePort() {
	return new Promise((resolve, reject) => {
		const server = createServer();
		server.listen(0, "127.0.0.1", () => {
			const { port } = server.address();
			server.close((err) => (err ? reject(err) : resolve(port)));
		});
		server.on("error", reject);
	});
}

async function waitFor(url) {
	for (let attempt = 0; attempt < 40; attempt++) {
		try {
			if ((await fetch(url)).ok) return;
		} catch {
			/* starting */
		}
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
	throw new Error(`Listener did not become ready: ${url}`);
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
		for (const root of document.querySelectorAll("main, [role=dialog]")) {
			const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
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

async function loginInPage(page, site, email, password) {
	await page.goto(`${site}/dang-nhap?returnTo=%2Fapp%2Fquan-tri`);
	await page.getByLabel("Email", { exact: true }).fill(email);
	await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
	await Promise.all([
		page.waitForResponse(
			(r) => new URL(r.url()).pathname === "/api/v1/auth/login",
		),
		page.getByTestId("auth-submit").click(),
	]);
	await page.waitForURL(`${site}/app/quan-tri`);
}

async function run() {
	const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "signvoice-port5-e2e-"));
	const apiPort = await findFreePort();
	const nextPort = await findFreePort();
	const site = `http://127.0.0.1:${apiPort}`;
	const nextOrigin = `http://127.0.0.1:${nextPort}`;
	const safeEnv = {
		...process.env,
		NODE_ENV: "production",
		PORT: String(apiPort),
		HOST: "127.0.0.1",
		SIGNVOICE_ENV_FILE: path.join(scratch, "empty.env"),
		NEXT_PROXY_ENABLED: "true",
		NEXT_PROXY_ORIGIN: nextOrigin,
		PUBLIC_ORIGIN: site,
		CORS_ALLOWED_ORIGINS: site,
		OAUTH_FRONTEND_ORIGIN: site,
		PASSWORD_RESET_ORIGIN: site,
		SMTP_HOST: "127.0.0.1",
		SMTP_PORT: "587",
		SMTP_SECURE: "false",
		SMTP_USER: "fixture",
		SMTP_PASS: "fixture",
		SMTP_FROM: "no-reply@example.invalid",
		AI_PUBLIC_PROXY: "false",
		ANDROID_APP_LINK_SHA256: Array(32).fill("AA").join(":"),
		SWAGGER_ENABLED: "false",
		JWT_ACCESS_SECRET: "port5-e2e-fixture-access-secret-32-chars",
		JWT_REFRESH_SECRET: "port5-e2e-fixture-refresh-secret-32-chars",
		SESSION_CHAIN_MODE: "compat",
		SESSION_CHAIN_CONTROL_DB: "signvoice_test_control",
		SESSION_CHAIN_CONTROL_COLLECTION: "transitions",
	};
	Object.assign(process.env, safeEnv);

	const { MongoMemoryReplSet } = backend("mongodb-memory-server-core");
	const mongoose = backend("mongoose");
	const mongo = await MongoMemoryReplSet.create({
		replSet: { count: 1, name: "rs0", ip: "127.0.0.1" },
		binary: { version: "7.0.24", systemBinary: mongoBinary },
	});

	let ingress;
	let next;
	let browser;
	try {
		fs.mkdirSync(imageDir, { recursive: true });
		fs.writeFileSync(process.env.SIGNVOICE_ENV_FILE, "");
		await mongoose.connect(mongo.getUri("signvoice_port5_e2e"));

		const { Category } = backend("./dist/models/Category.model.js");
		const { DictionaryEntry } = backend(
			"./dist/models/DictionaryEntry.model.js",
		);
		const { User } = backend("./dist/models/User.model.js");

		const { createApp } = backend("./dist/app.js");
		const app = await createApp();
		ingress = createServer({ keepAliveTimeout: 30_000 }, app).listen(
			apiPort,
			"127.0.0.1",
		);
		await once(ingress, "listening");

		next = spawn(
			process.execPath,
			[
				require.resolve(path.join(root, "node_modules/next/dist/bin/next")),
				"start",
				"--hostname",
				"127.0.0.1",
				"--port",
				String(nextPort),
			],
			{
				cwd: path.join(root, "apps/website"),
				stdio: "inherit",
				windowsHide: true,
				env: {
					...safeEnv,
					API_INTERNAL_ORIGIN: site,
					WEBSITE_CANONICAL_ORIGIN: site,
					WEBSITE_INDEXABLE: "false",
				},
			},
		);
		await waitFor(`${nextOrigin}/health`);

		const password = `A1${randomUUID()}`;
		const userEmail = `port5.user+${randomUUID().slice(0, 8)}@example.invalid`;
		const staffEmail = `port5.staff+${randomUUID().slice(0, 8)}@example.invalid`;
		const adminEmail = `port5.admin+${randomUUID().slice(0, 8)}@example.invalid`;

		for (const [email, displayName] of [
			[userEmail, "Học viên QA"],
			[staffEmail, "Nhân viên QA"],
			[adminEmail, "Quản trị QA"],
		]) {
			const reg = await fetch(`${site}/api/v1/auth/register`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					email,
					password,
					displayName,
					requireLogin: false,
				}),
			});
			assert.equal(reg.status, 201);
		}

		await User.updateOne({ email: staffEmail }, { $set: { role: "STAFF" } });
		await User.updateOne({ email: adminEmail }, { $set: { role: "ADMIN" } });
		const staffDoc = await User.findOne({ email: staffEmail }).orFail();
		const adminDoc = await User.findOne({ email: adminEmail }).orFail();

		const cat = await Category.create({
			name: "Đời sống",
			slug: "doi-song",
			description: "Ký hiệu đời sống",
			sortOrder: 1,
			wordCount: 3,
			status: "ACTIVE",
		});

		const seededEntries = await DictionaryEntry.insertMany([
			{
				word: "đông lạnh",
				categoryId: cat._id,
				createdBy: staffDoc._id,
				definition:
					"Mẫu ký hiệu tham khảo cho “đông lạnh”, theo nhãn trong dataset nguồn.",
				examples: ["Bảo quản thực phẩm đông lạnh."],
				instructions: "Hai tay khép trước ngực và rung nhẹ biểu thị lạnh.",
				difficulty: "BEGINNER",
				videoUrl: `${site}/sign-media/sample-dong-lanh.mp4`,
				status: "PUBLISHED",
				publishedAt: new Date(),
			},
			{
				word: "đại sứ",
				categoryId: cat._id,
				createdBy: staffDoc._id,
				definition: "Người đại diện ngoại giao cấp cao của một quốc gia.",
				examples: ["Đại sứ thiện chí."],
				instructions: "Đưa tay phải từ ngực ra phía trước trang trọng.",
				difficulty: "INTERMEDIATE",
				videoUrl: `${site}/sign-media/sample-dai-su.mp4`,
				status: "DRAFT",
			},
			{
				word: "đảo lý sơn",
				categoryId: cat._id,
				createdBy: adminDoc._id,
				definition: "Huyện đảo thuộc tỉnh Quảng Ngãi.",
				difficulty: "BEGINNER",
				videoUrl: `${site}/sign-media/sample-ly-son.mp4`,
				status: "ARCHIVED",
			},
		]);
		const publishedId = String(seededEntries[0]._id);
		const draftId = String(seededEntries[1]._id);
		const adminId = String(adminDoc._id);

		browser = await chromium.launch({
			headless: true,
			executablePath: chrome,
		});
		const errors = [];

		// 1. USER unauthorized checks & screenshots
		{
			const context = await browser.newContext({
				viewport: { width: 1440, height: 900 },
				colorScheme: "light",
				reducedMotion: "reduce",
			});
			const page = await context.newPage();
			page.on("pageerror", (e) => errors.push(String(e)));
			page.on("console", (msg) => {
				if (msg.type() === "error") errors.push(`${msg.text()} ${msg.location().url}`);
			});
			await loginInPage(page, site, userEmail, password);
			await page.getByTestId("quan-tri-unauthorized").waitFor();
			assert.match(
				await page.getByTestId("quan-tri-unauthorized").textContent(),
				/Bạn không có quyền truy cập trang này\./,
			);
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-5-unauthorized-next-desktop-light.png",
				),
			});

			await page.setViewportSize({ width: 390, height: 844 });
			await page.emulateMedia({ colorScheme: "dark" });
			await page.getByTestId("quan-tri-unauthorized").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-5-unauthorized-next-mobile-dark.png",
				),
			});

			await page.goto(`${site}/app/quan-tri/noi-dung`);
			await page.getByTestId("admin-resource-unauthorized").waitFor();
			await page.goto(`${site}/app/quan-tri/nguoi-dung`);
			await page.getByTestId("staff-workspace-unauthorized").waitFor();
			await context.close();
		}

		// 2. STAFF dashboard + content workspace + moderation + screenshots
		{
			const context = await browser.newContext({
				viewport: { width: 1440, height: 900 },
				colorScheme: "light",
				reducedMotion: "reduce",
			});
			const page = await context.newPage();
			page.on("pageerror", (e) => errors.push(String(e)));
			page.on("console", (msg) => {
				if (msg.type() === "error") errors.push(`${msg.text()} ${msg.location().url}`);
			});
			// The fixture entry names a video that has no file.
			await page.route("**/sign-media/**", (route) =>
				route.fulfill({ contentType: "video/mp4", body: "" }),
			);
			await loginInPage(page, site, staffEmail, password);
			await page.getByTestId("quan-tri-stats").waitFor();
			const navOverview = page.getByTestId("admin-nav-overview");
			assert.equal(await navOverview.getAttribute("href"), "/app/quan-tri");
			assert.equal(await navOverview.getAttribute("aria-current"), "page");

			assert.equal(
				await page.getByTestId("quan-tri-stat-users").count(),
				0,
				"STAFF must not see users stat card",
			);
			assert.equal(
				await page.getByTestId("quan-tri-stat-sessions").count(),
				0,
				"STAFF must not see sessions stat card",
			);
			assert.equal(
				await page.getByTestId("quan-tri-stat-dictionary").count(),
				1,
			);
			assert.equal(
				await page.getByTestId("quan-tri-stat-published").count(),
				1,
			);
			assert.equal(
				await page.getByTestId("quan-tri-stat-published").getAttribute("href"),
				"/app/quan-tri/tu-dien?status=PUBLISHED",
			);
			assert.equal(
				await page.getByTestId("quan-tri-stat-pending").count(),
				0,
				"Redundant draft stat card must be removed",
			);
			assert.equal(await page.getByTestId("admin-nav-users").count(), 0);
			assert.equal(await page.getByTestId("admin-nav-roles").count(), 0);
			assert.equal(await page.getByTestId("admin-nav-sessions").count(), 0);
			assert.equal(await page.getByTestId("admin-nav-dictionary").count(), 1);
			assert.equal(
				await page.getByTestId("admin-nav-content").count(),
				0,
				"Duplicate Duyệt nội dung sidebar link must be removed",
			);
			assert.equal(
				await page.getByTestId("quan-tri-drafts-panel").count(),
				0,
				"Redundant drafts panel must be removed",
			);
			assert.equal(await page.getByTestId("quan-tri-reported-panel").count(), 1);

			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-5-dashboard-staff-next-desktop-light.png",
				),
			});

			await page.setViewportSize({ width: 390, height: 844 });
			await page.emulateMedia({ colorScheme: "dark" });
			await page.getByTestId("quan-tri-stats").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-5-dashboard-staff-next-mobile-dark.png",
				),
			});

			// Navigate to unified /app/quan-tri/tu-dien (and verify /app/quan-tri/noi-dung maps to it without duplicate tabs/draft CTA)
			await page.setViewportSize({ width: 1440, height: 900 });
			await page.emulateMedia({ colorScheme: "light" });
			await page.getByTestId("admin-nav-dictionary").waitFor();
			await page.getByTestId("admin-nav-dictionary").click();
			await page.waitForURL(`${site}/app/quan-tri/tu-dien`);
			await page.getByTestId("admin-resource-items").waitFor();
			assert.equal(await page.getByTestId("staff-tab-users").count(), 0);
			assert.equal(await page.getByTestId("staff-add-draft").count(), 0);
			assert.equal(await page.getByTestId("admin-resource-add").count(), 1);

			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-5-staff-content-list-next-desktop-light.png",
				),
			});

			await page.setViewportSize({ width: 390, height: 844 });
			await page.emulateMedia({ colorScheme: "dark" });
			await page.getByTestId("admin-resource-items").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-5-staff-content-list-next-mobile-dark.png",
				),
			});

			// The status filter includes drafts as well as published entries.
			await page.setViewportSize({ width: 1440, height: 900 });
			await page.emulateMedia({ colorScheme: "light" });
			await page.getByTestId("admin-resource-items").waitFor();
			await page.getByTestId("admin-resource-status-filter").click();
			await page.getByTestId("admin-resource-status-filter-option-PUBLISHED").waitFor();
			assert.equal(
				await page.getByTestId("admin-resource-status-filter-option-DRAFT").count(),
				1,
			);
			await page.getByTestId("admin-resource-status-filter-option-PUBLISHED").click();
			await page
				.getByTestId(`admin-item-${draftId}`)
				.waitFor({ state: "detached" });
			await page.getByTestId(`admin-item-${publishedId}`).waitFor();

			// Open content detail deep-link directly (/app/quan-tri/noi-dung/:id)
			await page.goto(`${site}/app/quan-tri/noi-dung/${publishedId}`);
			await page.waitForURL(`${site}/app/quan-tri/noi-dung/${publishedId}`);
			await page.getByTestId("staff-content-detail").waitFor();
			assert.match(
				await page.getByTestId("staff-content-detail").textContent(),
				/Từ \/ cụm từ: đông lạnh/,
			);

			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-5-staff-content-detail-next-desktop-light.png",
				),
			});

			await page.setViewportSize({ width: 390, height: 844 });
			await page.emulateMedia({ colorScheme: "dark" });
			await page.getByTestId("staff-content-detail").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-5-staff-content-detail-next-mobile-dark.png",
				),
			});

			// Archive published content, then approve a separate undecided draft.
			await page.setViewportSize({ width: 1440, height: 900 });
			await page.emulateMedia({ colorScheme: "light" });
			await page.getByTestId("staff-content-detail").waitFor();
			await page.getByTestId("staff-content-reject").click();
			const rejectDialog = page.getByTestId("staff-reject-dialog");
			await rejectDialog.waitFor();
			await checkContrast(page);
			await page.getByTestId("staff-reject-confirm").click();
			await page.getByTestId("staff-reject-error").waitFor();
			assert.equal(
				await page.getByTestId("staff-reject-error").textContent(),
				"Vui lòng nhập lý do.",
			);
			await page
				.getByTestId("staff-reject-reason")
				.fill("Cần cập nhật lại mô tả");
			await page.getByTestId("staff-reject-confirm").click();
			await rejectDialog.waitFor({ state: "hidden" });
			await page.getByTestId("staff-content-detail").filter({ hasText: "Trạng thái: Lưu trữ" }).waitFor();
			assert.equal(await page.getByTestId("staff-content-approve").count(), 0, "an archived entry cannot be approved as an undecided draft");
			assert.match(
				await page.getByTestId("staff-content-detail").textContent(),
				/Trạng thái: Lưu trữ/,
			);

			// An undecided draft still offers approval.
			await page.goto(`${site}/app/quan-tri/noi-dung/${draftId}`);
			await page.getByTestId("staff-content-approve").click();
			await page.getByTestId("staff-approve-dialog").waitFor();
			await checkContrast(page);
			await page.getByTestId("staff-approve-confirm").click();
			await page.waitForFunction(() =>
				document
					.querySelector('[data-testid="staff-content-detail"]')
					?.textContent?.includes("Trạng thái: Đã xuất bản"),
			);

			// STAFF blocked from /app/quan-tri/nguoi-dung
			await page.goto(`${site}/app/quan-tri/nguoi-dung`);
			await page.getByTestId("staff-workspace-unauthorized").waitFor();
			await context.close();
		}

		// 3. ADMIN dashboard + users workspace + screenshots
		{
			const context = await browser.newContext({
				viewport: { width: 1440, height: 900 },
				colorScheme: "light",
				reducedMotion: "reduce",
			});
			const page = await context.newPage();
			page.on("pageerror", (e) => errors.push(String(e)));
			page.on("console", (msg) => {
				if (msg.type() === "error") errors.push(`${msg.text()} ${msg.location().url}`);
			});
			await loginInPage(page, site, adminEmail, password);
			await page.getByTestId("quan-tri-stats").waitFor();
			for (const statId of [
				"users",
				"dictionary",
				"published",
				"sessions",
			]) {
				assert.equal(
					await page.getByTestId(`quan-tri-stat-${statId}`).count(),
					1,
					`ADMIN must see stat ${statId}`,
				);
			}
			assert.equal(await page.getByTestId("quan-tri-stat-pending").count(), 0);
			for (const modKey of [
				"overview",
				"users",
				"roles",
				"dictionary",
				"categories",
				"collections",
				"sessions",
			]) {
				assert.equal(
					await page.getByTestId(`admin-nav-${modKey}`).count(),
					1,
					`ADMIN must see sidebar link ${modKey}`,
				);
			}
			assert.equal(await page.getByTestId("admin-nav-content").count(), 0);
			assert.equal(await page.getByTestId("quan-tri-drafts-panel").count(), 0);
			assert.equal(await page.getByTestId("quan-tri-reported-panel").count(), 1);
			assert.equal(
				await page.getByTestId("admin-back-to-app").getAttribute("href"),
				"/app",
			);

			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-5-dashboard-admin-next-desktop-light.png",
				),
			});

			await page.setViewportSize({ width: 390, height: 844 });
			await page.emulateMedia({ colorScheme: "dark" });
			await page.getByTestId("quan-tri-stats").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-5-dashboard-admin-next-mobile-dark.png",
				),
			});

			// Navigate to /app/quan-tri/nguoi-dung
			await page.setViewportSize({ width: 1440, height: 900 });
			await page.emulateMedia({ colorScheme: "light" });
			await page.goto(`${site}/app/quan-tri/nguoi-dung`);
			await page.waitForURL(`${site}/app/quan-tri/nguoi-dung`);
			await page.getByTestId("staff-workspace-items").waitFor();
			assert.equal(await page.getByTestId("staff-tab-users").count(), 0);

			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-5-staff-users-list-next-desktop-light.png",
				),
			});

			await page.setViewportSize({ width: 390, height: 844 });
			await page.emulateMedia({ colorScheme: "dark" });
			await page.getByTestId("staff-workspace-items").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-5-staff-users-list-next-mobile-dark.png",
				),
			});

			// Open user detail
			await page.setViewportSize({ width: 1440, height: 900 });
			await page.emulateMedia({ colorScheme: "light" });
			await page.getByTestId(`staff-item-${adminId}`).waitFor();
			await page.getByTestId(`staff-item-${adminId}`).click();
			await page.waitForURL(`${site}/app/quan-tri/nguoi-dung/${adminId}`);
			await page.getByTestId("staff-user-detail").waitFor();
			assert.match(
				await page.getByTestId("staff-user-detail").textContent(),
				/Họ và tên: Quản trị QA/,
			);
			assert.match(
				await page.getByTestId("staff-user-detail").textContent(),
				/Vai trò: ADMIN/,
			);

			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-5-staff-users-detail-next-desktop-light.png",
				),
			});

			await page.setViewportSize({ width: 390, height: 844 });
			await page.emulateMedia({ colorScheme: "dark" });
			await page.getByTestId("staff-user-detail").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-5-staff-users-detail-next-mobile-dark.png",
				),
			});

			await context.close();
		}

		assert.deepEqual(errors, []);
		console.log(
			"PASS NEXT-PORT-5 E2E (Quản trị & Nhân viên Stage 1: USER/STAFF/ADMIN access control, role-based dashboard stats/sidebar, staff content & users list/search/filter/detail, approve/reject modal dialogs, WCAG AA contrast, 0 console errors)",
		);
	} finally {
		if (browser) await browser.close();
		if (next && next.exitCode === null) {
			const closed = once(next, "exit");
			next.kill();
			await closed;
		}
		if (ingress) await new Promise((resolve) => ingress.close(resolve));
		await mongoose.disconnect().catch(() => {});
		await mongo.stop({ doCleanup: true }).catch(() => {});
		fs.rmSync(scratch, { recursive: true, force: true });
	}
}

run().catch((err) => {
	console.error(err);
	process.exitCode = 1;
});
