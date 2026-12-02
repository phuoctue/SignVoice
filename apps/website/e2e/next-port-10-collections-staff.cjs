// NEXT-PORT-10: Collections (Discover, Shared preview, Personal word create/edit & attach) + Staff content editor.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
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
	process.env.PORT10_IMAGE_DIR || "E:/WorkSpace/SignVoice/Image";

const staffId = "51a110ca1d1c700000000002";
const otherStaffId = "51a110ca1d1c700000000099";
const catId = "51a110ca1d1c700000000021";
const colId = "51a110ca1d1c700000000051";
const importedColId = "51a110ca1d1c700000000059";
const shareCode = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const contentId = "51a110ca1d1c700000000032";
const pwExisting1 = "51a110ca1d1c700000000081";
const pwExisting2 = "51a110ca1d1c700000000082";
const pwInCol = "51a110ca1d1c700000000083";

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
	for (let attempt = 0; attempt < 90; attempt++) {
		try {
			const res = await fetch(url);
			if (res.ok || res.status < 500) return;
		} catch {
			/* starting */
		}
		await new Promise((resolve) => setTimeout(resolve, 400));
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

function createStore() {
	return {
		publicCollections: [
			{
				_id: colId,
				name: "Giao tiếp khi đi khám",
				description: "Các ký hiệu thường dùng ở phòng khám và bệnh viện.",
				wordCount: 12,
				shareCode,
				avatarImage: "",
				thumbnailUrl: "",
			},
			{
				_id: "51a110ca1d1c700000000052",
				name: "Hỏi đường và di chuyển",
				description: "Mẫu ký hiệu ngắn gọn khi đi xe buýt, nhà ga.",
				wordCount: 8,
				shareCode: "11223344556677889900aabbccddeeff",
				avatarImage: "",
				thumbnailUrl: "",
			},
		],
		myCollections: [
			{
				_id: colId,
				name: "Giao tiếp khi đi khám",
				description: "Các ký hiệu thường dùng ở phòng khám.",
				wordCount: 2,
				libraryWordCount: 1,
				personalWordCount: 1,
				reviewCount: 1,
				avatarImage: "",
				shareCode: "",
				discoverable: false,
				moderationState: "CLEAR",
			},
		],
		collectionItems: [
			{
				_id: "51a110ca1d1c700000000031",
				word: "bác sĩ",
				definition: "Người khám và điều trị bệnh tại cơ sở y tế.",
				usageExample: "Tôi cần gặp bác sĩ.",
				isPersonal: false,
				stage: "LEARNING",
				personalNote: "Nhớ động tác bắt mạch",
			},
			{
				_id: pwInCol,
				word: "quầy thuốc",
				definition: "Nơi mua thuốc theo đơn.",
				usageExample: "Quầy thuốc ở tầng một.",
				notes: "Chạm hai ngón tay",
				videoUrl: "https://example.invalid/quay-thuoc.mp4",
				isPersonal: true,
				stage: "PRIVATE",
			},
		],
		availablePersonal: [
			{
				_id: pwExisting1,
				word: "sổ khám bệnh",
				definition: "Quyển sổ ghi lịch sử khám.",
				usageExample: "Mang theo sổ khám bệnh.",
			},
			{
				_id: pwExisting2,
				word: "phòng chờ",
				definition: "Khu vực ngồi chờ gọi tên.",
				usageExample: "",
			},
		],
		categories: [
			{
				_id: catId,
				name: "Từ điển ký hiệu",
				slug: "tu-dien-ky-hieu",
				status: "ACTIVE",
			},
		],
		staffContent: {
			_id: contentId,
			word: "đại sứ",
			definition: "Người đại diện ngoại giao cấp cao của một quốc gia.",
			status: "DRAFT",
			categoryId: { _id: catId, name: "Từ điển ký hiệu" },
			difficulty: "INTERMEDIATE",
			videoUrl: "https://signvoice.test/sign-media/dai-su.mp4",
			thumbnailUrl: "",
			usageExample: "Đại sứ thiện chí.",
			notes: "Giữ bàn tay thẳng khi di chuyển.",
			tags: ["ngoại giao"],
			createdBy: { _id: staffId, displayName: "Nhân sự QA" },
		},
		reports: [],
	};
}

async function createAuthedContext(
	browser,
	store,
	{
		authUser,
		viewport = { width: 1280, height: 800 },
		colorScheme = "light",
	} = {},
) {
	const context = await browser.newContext({
		viewport,
		colorScheme,
		reducedMotion: "reduce",
	});
	await context.addInitScript(
		({ uid, urole, scheme }) => {
			if (!sessionStorage.getItem("port10-e2e-init")) {
				localStorage.setItem("flutter.user_id", JSON.stringify(uid));
				localStorage.setItem("flutter.user_role", JSON.stringify(urole));
				localStorage.setItem("signvoice.theme", scheme);
				sessionStorage.setItem("port10-e2e-init", "1");
			}
		},
		{ uid: authUser._id, urole: authUser.role, scheme: colorScheme },
	);

	const requests = [];
	const errors = [];
	// Fixture video hosts do not exist; serve real media without hiding browser errors.
	await context.route(/^https:\/\/(?:example\.invalid|signvoice\.test)\/.*\.mp4$/, (route) =>
		route.fulfill({ path: path.join(__dirname, "fixtures/sign.mp4"), contentType: "video/mp4" }),
	);

	await context.route("**/api/v1/**", async (route) => {
		const req = route.request();
		const url = new URL(req.url());
		const apiPath = url.pathname.slice(7);
		const method = req.method();
		let postBody = null;
		try {
			postBody = req.postDataJSON();
		} catch {
			postBody = req.postData();
		}
		requests.push({ method, path: apiPath, query: url.search, body: postBody });

		const reply = (data, status = 200) =>
			route.fulfill({ status, json: { success: true, data } });
		const fail = (status, code, message = code) =>
			route.fulfill({
				status,
				json: { success: false, error: { code, message } },
			});

		if (apiPath === "/auth/refresh") {
			return reply({ accessToken: "fixture-port10-token" });
		}
		if (apiPath === "/auth/me" || apiPath === "/users/profile") {
			return reply({ ...authUser, id: authUser._id });
		}
		if (apiPath === "/categories" && method === "GET") {
			return reply(store.categories);
		}
		if (apiPath === "/shared-collections" && method === "GET") {
			const q = (url.searchParams.get("search") || "").toLowerCase();
			const filtered = store.publicCollections.filter(
				(c) => !q || c.name.toLowerCase().includes(q),
			);
			return reply({
				items: filtered,
				pagination: { page: 1, pages: 1, total: filtered.length, limit: 10 },
			});
		}
		if (apiPath === `/shared-collections/${shareCode}` && method === "GET") {
			return reply({
				collection: {
					_id: colId,
					name: "Giao tiếp khi đi khám",
					description: "Các ký hiệu thường dùng ở phòng khám và bệnh viện.",
					wordCount: 2,
					avatarImage: "",
				},
				items: [
					{
						_id: "51a110ca1d1c700000000031",
						word: "bác sĩ",
						definition: "Người khám và điều trị bệnh tại cơ sở y tế.",
						usageExample: "Tôi cần gặp bác sĩ.",
					},
					{
						_id: "51a110ca1d1c700000000033",
						word: "đau đầu",
						definition: "Cảm giác đau nhức ở vùng đầu.",
						usageExample: "Hôm nay tôi hơi đau đầu.",
					},
				],
				pagination: { page: 1, pages: 1, total: 2, limit: 10 },
			});
		}
		if (
			apiPath === `/shared-collections/${shareCode}/reports` &&
			method === "POST"
		) {
			store.reports.push(postBody);
			return reply({ reported: true });
		}
		if (apiPath === "/sign-collections" && method === "GET") {
			return reply({
				items: store.myCollections,
				pagination: {
					page: 1,
					pages: 1,
					total: store.myCollections.length,
					limit: 10,
				},
			});
		}
		if (apiPath === "/sign-collections/import" && method === "POST") {
			store.myCollections.unshift({
				_id: importedColId,
				name: "Giao tiếp khi đi khám",
				description: "Các ký hiệu thường dùng ở phòng khám và bệnh viện.",
				wordCount: 2,
				libraryWordCount: 2,
				personalWordCount: 0,
				reviewCount: 0,
				avatarImage: "",
				shareCode: "",
				discoverable: false,
				moderationState: "CLEAR",
			});
			return reply({ _id: importedColId, alreadySaved: false });
		}
		if (
			(apiPath === `/sign-collections/${colId}` ||
				apiPath === `/sign-collections/${importedColId}`) &&
			method === "GET"
		) {
			const targetId = apiPath.split("/").pop();
			const meta =
				store.myCollections.find((c) => c._id === targetId) ||
				store.myCollections[0];
			const personalCount = store.collectionItems.filter(
				(i) => i.isPersonal,
			).length;
			const libCount = store.collectionItems.length - personalCount;
			return reply({
				collection: {
					...meta,
					wordCount: store.collectionItems.length,
					libraryWordCount: libCount,
					personalWordCount: personalCount,
				},
				summary: {
					total: store.collectionItems.length,
					review: 0,
					personal: personalCount,
				},
				items: store.collectionItems,
				pagination: {
					page: 1,
					pages: 1,
					total: store.collectionItems.length,
					limit: 10,
				},
			});
		}
		if (
			apiPath === `/sign-collections/${colId}/personal-words/available` &&
			method === "GET"
		) {
			const q = (url.searchParams.get("search") || "").toLowerCase();
			const filtered = store.availablePersonal.filter(
				(w) => !q || w.word.toLowerCase().includes(q),
			);
			return reply({
				items: filtered,
				pagination: { page: 1, pages: 1, total: filtered.length, limit: 10 },
			});
		}
		if (
			apiPath === `/sign-collections/${colId}/personal-words/attach` &&
			method === "POST"
		) {
			const ids = new Set(postBody.wordIds || []);
			const moved = store.availablePersonal.filter((w) => ids.has(w._id));
			store.availablePersonal = store.availablePersonal.filter(
				(w) => !ids.has(w._id),
			);
			for (const w of moved) {
				store.collectionItems.push({ ...w, isPersonal: true, stage: "PRIVATE" });
			}
			return reply({ attached: true });
		}
		if (
			apiPath === `/sign-collections/${colId}/personal-words` &&
			method === "POST"
		) {
			const created = {
				_id: "51a110ca1d1c700000000089",
				...postBody,
				isPersonal: true,
				stage: "PRIVATE",
			};
			store.collectionItems.push(created);
			return reply(created, 201);
		}
		const pwPatch = apiPath.match(
			new RegExp(`^/sign-collections/${colId}/personal-words/([a-f0-9]{24})$`, "i"),
		);
		if (pwPatch && method === "PATCH") {
			const target = store.collectionItems.find((i) => i._id === pwPatch[1]);
			if (!target) return fail(404, "PERSONAL_WORD_NOT_FOUND");
			Object.assign(target, postBody);
			return reply(target);
		}
		if (apiPath === `/staff/content/${contentId}` && method === "GET") {
			return reply(store.staffContent);
		}
		if (apiPath === `/staff/content/${contentId}` && method === "PATCH") {
			Object.assign(store.staffContent, postBody);
			return reply(store.staffContent);
		}
		return reply({ items: [], unread: 0 });
	});

	const page = await context.newPage();
	page.setDefaultTimeout(90_000);
	page.on("pageerror", (e) => errors.push(String(e)));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return { page, context, requests, errors };
}

async function run() {
	fs.mkdirSync(imageDir, { recursive: true });
	const nextPort = process.env.PORT10_ORIGIN ? 0 : await findFreePort();
	const site = process.env.PORT10_ORIGIN || `http://127.0.0.1:${nextPort}`;
	const nextBin = require.resolve(
		path.join(root, "node_modules/next/dist/bin/next"),
	);
	const cleanEnv = { ...process.env };
	delete cleanEnv.TURBOPACK_DEV;
	delete cleanEnv.TURBOPACK_BUILD;
	const next = process.env.PORT10_ORIGIN
		? undefined
		: spawn(
				process.execPath,
				[
					nextBin,
					"dev",
					"--hostname",
					"127.0.0.1",
					"--port",
					String(nextPort),
				],
				{
					cwd: path.join(root, "apps/website"),
					env: cleanEnv,
					stdio: "pipe",
				},
			);

	try {
		await waitFor(`${site}/app/tu-dien/bo-suu-tap/kham-pha`);
		const browser = await chromium.launch({
			headless: true,
			executablePath: chrome,
		});
		const staffUser = {
			_id: staffId,
			displayName: "Nhân sự QA",
			email: "qa-staff@signvoice.test",
			role: "STAFF",
			isGuest: false,
			permissions: [
				"staff:access",
				"dictionary:read",
				"dictionary:write",
				"content:publish",
			],
		};

		try {
			const store = createStore();
			// --- Desktop Light full flow ---
			const desktop = await createAuthedContext(browser, store, {
				authUser: staffUser,
				viewport: { width: 1280, height: 800 },
				colorScheme: "light",
			});
			const { page } = desktop;

			// 1. Discover screen
			await page.goto(`${site}/app/tu-dien/bo-suu-tap/kham-pha`);
			await page.getByTestId("collection-discover-grid").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-10-after-next-discover-desktop-light.png",
				),
			});

			// Search empty state
			await page.getByPlaceholder("Tìm bộ công khai").fill("khongtontai");
			await page.getByTestId("collection-discover-empty").waitFor();
			await page.getByPlaceholder("Tìm bộ công khai").fill("");
			await page.getByTestId("collection-discover-grid").waitFor();

			// 2. Click into shared preview
			await page.getByTestId(`discover-card-${colId}`).click();
			await page.getByTestId("collection-shared").waitFor();
			await page.getByTestId("shared-collection-items").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-10-after-next-shared-desktop-light.png",
				),
			});

			// Expand a word
			await page.getByRole("button", { name: "bác sĩ" }).click();
			await page.getByText("Người khám và điều trị bệnh tại cơ sở y tế.").waitFor();

			// Report flow with validation
			await page.getByTestId("shared-report-open-desktop").click();
			await page.getByTestId("shared-report-dialog").waitFor();
			await page.getByTestId("shared-report-submit").click();
			await page.getByTestId("shared-report-category-error").waitFor();
			await page.getByTestId("shared-report-category").selectOption("OTHER");
			await page.getByTestId("shared-report-details").fill("ngắn");
			await page.getByTestId("shared-report-submit").click();
			await page.getByTestId("shared-report-details-error").waitFor();
			await page
				.getByTestId("shared-report-details")
				.fill("Nội dung cần kiểm tra lại rõ ràng.");
			await page.getByTestId("shared-report-submit").click();
			await page.getByTestId("shared-report-dialog").waitFor({ state: "detached" });
			assert.equal(store.reports.length, 1);

			// Import shared collection
			await page.getByTestId("shared-import-button").click();
			await page.waitForURL(new RegExp(`/app/tu-dien/bo-suu-tap/${importedColId}$`));

			// Share code dialog from collection list
			await page.goto(`${site}/app/tu-dien/bo-suu-tap`);
			await page.getByRole("button", { name: "Tôi có mã hoặc liên kết" }).click();
			await page.getByTestId("share-code-dialog").waitFor();
			await page.getByTestId("share-code-input").fill(shareCode);
			await page.getByTestId("share-code-submit").click();
			await page.waitForURL(
				new RegExp(`/app/tu-dien/bo-suu-tap/chia-se/${shareCode}$`),
			);

			// 3. Collection detail -> Create personal word & Edit personal word
			await page.goto(`${site}/app/tu-dien/bo-suu-tap/${colId}`);
			await page.getByText("quầy thuốc").waitFor();
			await page.getByRole("button", { name: "Thêm từ" }).click();
			await page.getByTestId("collection-add-create-personal").click();
			await page.getByTestId("personal-word-editor").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-10-after-next-personal-editor-desktop-light.png",
				),
			});
			// Validation check
			await page.getByTestId("personal-word-save").click();
			await page.getByTestId("personal-word-error-word").waitFor();
			await page.getByTestId("personal-word-input-word").fill("toa thuốc");
			await page
				.getByTestId("personal-word-input-definition")
				.fill("Đơn thuốc do bác sĩ kê.");
			await page
				.getByTestId("personal-word-input-video")
				.fill("https://example.invalid/toa-thuoc.mp4");
			await page.getByTestId("personal-word-save").click();
			await page
				.getByTestId("personal-word-editor")
				.waitFor({ state: "detached" });
			await page.getByText("toa thuốc").waitFor();

			// Attach existing personal words
			await page.goto(`${site}/app/tu-dien/bo-suu-tap/${colId}/tu-rieng`);
			await page.getByTestId("personal-picker-items").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-10-after-next-personal-picker-desktop-light.png",
				),
			});
			await page.getByLabel("sổ khám bệnh").check();
			await page.getByTestId("personal-picker-save").click();
			await page.waitForURL(new RegExp(`/app/tu-dien/bo-suu-tap/${colId}$`));
			await page.getByText("sổ khám bệnh").waitFor();

			// 4. Staff content detail & editor (Mục 5)
			await page.goto(`${site}/app/quan-tri/noi-dung/${contentId}`);
			await page.getByTestId("staff-content-detail").waitFor();
			await page.getByTestId("staff-content-edit").click();
			await page.getByTestId("admin-editor-dictionary").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-10-after-next-staff-editor-desktop-light.png",
				),
			});
			await page.getByTestId("admin-field-word").fill("đại sứ đặc mệnh");
			await page.getByTestId("admin-editor-submit").click();
			await page.getByTestId("admin-editor-confirm-dialog").waitFor();
			await page.getByTestId("admin-editor-confirm-save").click();
			await page.getByTestId("staff-content-detail").waitFor();
			await page.getByText("Từ / cụm từ: đại sứ đặc mệnh").waitFor();
			assert.ok(
				desktop.requests.some(
					(r) => r.method === "PATCH" && r.path === `/staff/content/${contentId}`,
				),
				"Expected PATCH /api/v1/staff/content/:id",
			);
			assert.deepEqual(desktop.errors, []);
			await desktop.context.close();

			// --- Permission guard: non-owner staff cannot see edit button ---
			const nonOwner = await createAuthedContext(browser, store, {
				authUser: { ...staffUser, _id: otherStaffId },
				viewport: { width: 1280, height: 800 },
				colorScheme: "light",
			});
			await nonOwner.page.goto(`${site}/app/quan-tri/noi-dung/${contentId}`);
			await nonOwner.page.getByTestId("staff-content-detail").waitFor();
			assert.equal(
				await nonOwner.page.getByTestId("staff-content-edit").count(),
				0,
			);
			await nonOwner.context.close();

			// --- Dark Desktop + Mobile Light & Dark screenshots & contrast ---
			for (const [label, viewport, colorScheme] of [
				["desktop-dark", { width: 1280, height: 800 }, "dark"],
				["mobile-light", { width: 390, height: 844 }, "light"],
				["mobile-dark", { width: 390, height: 844 }, "dark"],
			]) {
				const ctx = await createAuthedContext(browser, createStore(), {
					authUser: staffUser,
					viewport,
					colorScheme,
				});
				const p = ctx.page;
				await p.goto(`${site}/app/tu-dien/bo-suu-tap/kham-pha`);
				await p.getByTestId("collection-discover-grid").waitFor();
				await checkContrast(p);
				await p.screenshot({
					path: path.join(imageDir, `NEXT-PORT-10-after-next-discover-${label}.png`),
				});

				await p.goto(`${site}/app/tu-dien/bo-suu-tap/chia-se/${shareCode}`);
				await p.getByTestId("shared-collection-items").waitFor();
				await checkContrast(p);
				await p.screenshot({
					path: path.join(imageDir, `NEXT-PORT-10-after-next-shared-${label}.png`),
				});

				await p.goto(`${site}/app/tu-dien/bo-suu-tap/${colId}/tu-rieng`);
				await p.getByTestId("personal-picker-items").waitFor();
				await checkContrast(p);
				await p.screenshot({
					path: path.join(imageDir, `NEXT-PORT-10-after-next-personal-picker-${label}.png`),
				});

				await p.goto(`${site}/app/quan-tri/noi-dung/${contentId}`);
				await p.getByTestId("staff-content-edit").click();
				await p.getByTestId("admin-editor-dictionary").waitFor();
				await checkContrast(p);
				await p.screenshot({
					path: path.join(imageDir, `NEXT-PORT-10-after-next-staff-editor-${label}.png`),
				});

				assert.deepEqual(ctx.errors, [], `Console/page errors on ${label}`);
				await ctx.context.close();
			}

			console.log("NEXT-PORT-10 E2E + contrast + screenshots PASSED.");
		} finally {
			await browser.close();
		}
	} finally {
		if (next) next.kill();
	}
}

run().catch((err) => {
	console.error(err);
	process.exit(1);
});
