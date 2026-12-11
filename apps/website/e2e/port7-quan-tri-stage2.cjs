// NEXT-PORT-7: Admin Stage 2 (5 resources: users, roles, dictionary, categories, sessions + public collection moderation + AdminPasswordDialog).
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
	process.env.PORT7_IMAGE_DIR || "E:/WorkSpace/SignVoice/Image";
const axeSourcePath = (() => {
	const direct =
		process.env.W3_AXE ||
		"C:/Users/Phuoc Tue/AppData/Local/npm-cache/_npx/0f94ee7615faf582/node_modules/axe-core/axe.min.js";
	if (fs.existsSync(direct)) return direct;
	const npxDir = path.join(
		process.env.LOCALAPPDATA || "",
		"npm-cache/_npx",
	);
	if (fs.existsSync(npxDir)) {
		for (const entry of fs.readdirSync(npxDir)) {
			const candidate = path.join(
				npxDir,
				entry,
				"node_modules/axe-core/axe.min.js",
			);
			if (fs.existsSync(candidate)) return candidate;
		}
	}
	return null;
})();
const axeSource = axeSourcePath ? fs.readFileSync(axeSourcePath, "utf8") : null;

async function runAxe(page, label) {
	if (!axeSource) return;
	const hasAxe = await page.evaluate(() => Boolean(window.axe));
	if (!hasAxe) {
		await page.addScriptTag({ content: axeSource });
	}
	const result = await page.evaluate(async () => {
		const res = await window.axe.run(document, {
			runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
		});
		return res.violations.map((v) => ({
			id: v.id,
			impact: v.impact,
			help: v.help,
			nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
		}));
	});
	assert.deepEqual(
		result,
		[],
		`Axe WCAG AA violations (${label}): ${JSON.stringify(result)}`,
	);
}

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

function createFixtureStore() {
	return {
		users: [
			{
				_id: adminId,
				displayName: "Quản trị QA",
				email: "qa-admin@signvoice.test",
				role: "ADMIN",
				status: "ACTIVE",
				accountType: "LOCAL",
				isGuest: false,
			},
			{
				_id: staffId,
				displayName: "Nhân sự QA",
				email: "qa-staff@signvoice.test",
				role: "STAFF",
				customRoleId: roleEditorId,
				status: "ACTIVE",
				accountType: "LOCAL",
				isGuest: false,
			},
			{
				_id: userId,
				displayName: "Học viên QA",
				email: "qa-user@signvoice.test",
				role: "USER",
				status: "ACTIVE",
				accountType: "LOCAL",
				isGuest: false,
			},
			{
				_id: guestId,
				displayName: "Khách dùng thử",
				role: "USER",
				status: "ACTIVE",
				accountType: "GUEST",
				isGuest: true,
			},
		],
		roles: [
			{
				_id: roleAdminId,
				name: "Quản trị hệ thống",
				key: "ADMIN",
				description: "Toàn quyền quản trị tài khoản, phân quyền và cấu hình",
				permissions: [
					"admin:access",
					"staff:access",
					"users:read",
					"users:write",
					"roles:read",
					"roles:write",
					"dictionary:read",
					"dictionary:write",
					"content:publish",
					"categories:read",
					"categories:write",
					"collections:read",
					"collections:moderate",
					"sessions:read",
					"sessions:write",
				],
				system: true,
			},
			{
				_id: roleStaffId,
				name: "Nhân sự nội dung",
				key: "STAFF",
				description: "Quản lý từ điển, danh mục và kiểm duyệt nội dung",
				permissions: [
					"staff:access",
					"dictionary:read",
					"dictionary:write",
					"content:publish",
					"categories:read",
					"categories:write",
					"collections:read",
					"collections:moderate",
				],
				system: true,
			},
			{
				_id: roleEditorId,
				name: "Biên tập viên",
				key: "EDITOR_VSL",
				description: "Soạn thảo bản nháp từ điển và danh mục",
				permissions: [
					"staff:access",
					"dictionary:read",
					"dictionary:write",
					"categories:read",
				],
				system: false,
			},
		],
		categories: [
			{
				_id: catId1,
				name: "Từ điển ký hiệu",
				slug: "tu-dien-ky-hieu",
				description: "Kho từ vựng ngôn ngữ ký hiệu Việt Nam chuẩn hóa",
				sortOrder: 1,
				wordCount: 3420,
				status: "ACTIVE",
			},
			{
				_id: catId2,
				name: "Giao tiếp hằng ngày",
				slug: "giao-tiep-hang-ngay",
				description: "Các mẫu câu và từ vựng giao tiếp thông dụng",
				sortOrder: 2,
				wordCount: 5,
				status: "ARCHIVED",
			},
		],
		dictionary: [
			{
				_id: dictId1,
				word: "đông lạnh",
				definition:
					"Mẫu ký hiệu tham khảo cho “đông lạnh”, theo nhãn trong dataset nguồn.",
				categoryId: { _id: catId1, name: "Từ điển ký hiệu" },
				difficulty: "BEGINNER",
				status: "PUBLISHED",
				videoUrl: "https://signvoice.test/sign-media/dong-lanh.mp4",
				thumbnailUrl: "https://signvoice.test/sign-media/dong-lanh.jpg",
				usageExample: "Thực phẩm đông lạnh.",
				tags: ["thực phẩm", "đời sống"],
			},
			{
				_id: dictId2,
				word: "đại sứ",
				definition: "Người đại diện ngoại giao cấp cao của một quốc gia.",
				categoryId: { _id: catId1, name: "Từ điển ký hiệu" },
				difficulty: "INTERMEDIATE",
				status: "DRAFT",
				videoUrl: "https://signvoice.test/sign-media/dai-su.mp4",
				thumbnailUrl: "",
				usageExample: "Đại sứ thiện chí.",
				tags: ["ngoại giao"],
			},
			{
				_id: dictId3,
				word: "đảo lý sơn",
				definition: "Huyện đảo thuộc tỉnh Quảng Ngãi.",
				categoryId: { _id: catId2, name: "Giao tiếp hằng ngày" },
				difficulty: "BEGINNER",
				status: "ARCHIVED",
				videoUrl: "https://signvoice.test/sign-media/ly-son.mp4",
				thumbnailUrl: "",
				usageExample: "",
				tags: ["địa danh"],
			},
		],
		sessions: [
			{
				_id: sessionId1,
				userId: {
					_id: adminId,
					displayName: "Quản trị QA",
					email: "qa-admin@signvoice.test",
				},
				sessionType: "REGISTERED",
				deviceInfo: "Chrome 131 · Windows 11",
			},
			{
				_id: sessionId2,
				userId: {
					_id: userId,
					displayName: "Học viên QA",
					email: "qa-user@signvoice.test",
				},
				sessionType: "REGISTERED",
				deviceInfo: "Android 14 · Pixel 7",
			},
		],
		collections: [
			{
				_id: colId1,
				name: "Ký hiệu y tế khẩn cấp",
				description: "Bộ từ vựng dùng trong bệnh viện và cấp cứu",
				avatarImage: `data:image/jpeg;base64,${fs.readFileSync(path.join(__dirname, "fixtures/sign.jpg")).toString("base64")}`,
				wordCount: 12,
				openReports: 1,
				moderationState: "CLEAR",
				moderationReason: "",
				moderationVersion: 1,
				discoveryRequested: true,
				capturedAt: "2026-11-23T08:00:00.000Z",
				reviewRequestedAt: "2026-11-23T09:15:00.000Z",
				words: [
					{
						_id: dictId1,
						word: "bác sĩ",
						definition: "Người khám và điều trị bệnh tại cơ sở y tế.",
						usageExample: "Bác sĩ đang khám bệnh.",
					},
				],
			},
			{
				_id: colId2,
				name: "Từ vựng lớp học mùa thu",
				description: "Tổng hợp từ vựng buổi sinh hoạt câu lạc bộ",
				avatarImage: "data:image/png;base64,AAAA",
				wordCount: 8,
				openReports: 0,
				moderationState: "HIDDEN",
				moderationReason: "Đang rà soát lại danh sách từ ngữ theo chuẩn học phần.",
				moderationVersion: 2,
				discoveryRequested: true,
				capturedAt: "2026-11-22T14:30:00.000Z",
				words: [],
			},
		],
		reports: [
			{
				_id: reportId1,
				category: "MISLEADING",
				details: "Một số từ trong bộ chưa đúng ký hiệu y tế phổ thông.",
				status: "OPEN",
				resolution: "",
				createdAt: "2026-11-23T07:45:00.000Z",
			},
		],
		history: [
			{
				_id: histId1,
				action: "COLLECTION_MODERATION",
				from: "HIDDEN",
				to: "CLEAR",
				reason: "Đã xác minh nội dung hợp lệ và mở lại chia sẻ.",
				actorName: "Quản trị QA",
				actorRole: "ADMIN",
				createdAt: "2026-11-23T08:00:00.000Z",
			},
		],
		forceConflictOnce: false,
	};
}

async function createAuthedContext(
	browser,
	store,
	{
		authUser,
		viewport = { width: 1440, height: 900 },
		colorScheme = "light",
	} = {},
) {
	const context = await browser.newContext({
		viewport,
		colorScheme,
		reducedMotion: "reduce",
	});
	await context.addInitScript(
		({ uid, urole }) => {
			if (!sessionStorage.getItem("port7-e2e-init")) {
				localStorage.setItem("flutter.user_id", JSON.stringify(uid));
				localStorage.setItem("flutter.user_role", JSON.stringify(urole));
				sessionStorage.setItem("port7-e2e-init", "1");
			}
		},
		{ uid: authUser._id, urole: authUser.role },
	);

	const requests = [];
	const errors = [];
	let createdDictSeq = 0;

	await context.route("**/sign-media/**", async (route) => {
		const reqUrl = route.request().url();
		if (/\.(jpg|jpeg|png|webp)(\?|$)/i.test(reqUrl)) {
			return route.fulfill({
				status: 200,
				contentType: "image/jpeg",
				body: fs.readFileSync(path.join(__dirname, "fixtures/sign.jpg")),
			});
		}
		return route.fulfill({
			status: 200,
			contentType: "video/mp4",
			body: fs.readFileSync(path.join(__dirname, "fixtures/sign.mp4")),
		});
	});

	await context.route("**/api/v1/**", async (route) => {
		const req = route.request();
		const url = new URL(req.url());
		const apiPath = url.pathname.slice(7); // remove /api/v1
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
			return reply({ accessToken: "fixture-port7-token" });
		}
		if (apiPath === "/auth/me" || apiPath === "/users/profile") {
			return reply({ ...authUser, id: authUser._id });
		}
		if (apiPath === "/admin/stats") {
			return reply({
				users: { total: store.users.length },
				content: { total: 3425, published: 3420, pending: 5 },
				sessions: { active: store.sessions.length },
			});
		}
		if (apiPath === "/staff/stats") {
			return reply({content: {total:3425,published:3420,pending:5}});
		}
		if (apiPath === "/staff/reports") {
			return reply({items:[],total:0});
		}

		// Role & Category options for editors
		if (apiPath === "/admin/users/role-options" && method === "GET") {
			return reply([
				{ _id: "USER", name: "Học viên (USER)" },
				{ _id: "STAFF", name: "Nhân sự (STAFF)" },
				{ _id: "ADMIN", name: "Quản trị viên (ADMIN)" },
				...store.roles
					.filter((r) => !r.system)
					.map((r) => ({ _id: r._id, name: r.name })),
			]);
		}
		if (apiPath === "/categories" && method === "GET") {
			return reply(store.categories.filter((c) => c.status === "ACTIVE"));
		}

		// Admin Roles
		if (apiPath === "/admin/roles" && method === "GET") {
			const search = (url.searchParams.get("search") || "").toLowerCase();
			const filtered = store.roles.filter(
				(r) =>
					!search ||
					r.name.toLowerCase().includes(search) ||
					r.key.toLowerCase().includes(search),
			);
			return reply({
				items: filtered,
				pagination: { total: filtered.length, page: 1, pages: 1 },
			});
		}
		if (apiPath === "/admin/roles" && method === "POST") {
			const created = {
				_id: "51a110ca1d1c700000000019",
				name: postBody.name,
				key: postBody.key,
				description: postBody.description || "",
				permissions: postBody.permissions || [],
				system: false,
			};
			store.roles.push(created);
			return reply(created, 201);
		}
		const roleMatch = apiPath.match(/^\/admin\/roles\/([a-f0-9]{24})$/i);
		if (roleMatch) {
			const target = store.roles.find((r) => r._id === roleMatch[1]);
			if (!target) return fail(404, "NOT_FOUND");
			if (method === "PATCH") {
				Object.assign(target, postBody);
				return reply(target);
			}
			if (method === "DELETE") {
				store.roles = store.roles.filter((r) => r._id !== roleMatch[1]);
				return reply({ deleted: true });
			}
		}

		// Admin Users
		if (apiPath === "/admin/users" && method === "GET") {
			const search = (url.searchParams.get("search") || "").toLowerCase();
			const status = url.searchParams.get("status") || "";
			const filtered = store.users.filter((u) => {
				if (status && u.status !== status) return false;
				if (
					search &&
					!u.displayName.toLowerCase().includes(search) &&
					!(u.email || "").toLowerCase().includes(search)
				)
					return false;
				return true;
			});
			return reply({
				users: filtered,
				pagination: { total: filtered.length, page: 1, pages: 1 },
			});
		}
		if (apiPath === "/admin/users" && method === "POST") {
			const created = {
				_id: "51a110ca1d1c700000000009",
				displayName: postBody.displayName,
				email: postBody.email,
				role: postBody.role || "STAFF",
				customRoleId: postBody.customRoleId,
				status: "ACTIVE",
				accountType: "LOCAL",
				isGuest: false,
			};
			store.users.unshift(created);
			return reply(created, 201);
		}
		const userPassMatch = apiPath.match(
			/^\/admin\/users\/([a-f0-9]{24})\/password$/i,
		);
		if (userPassMatch && method === "POST") {
			return reply({ updated: true });
		}
		const userMatch = apiPath.match(/^\/admin\/users\/([a-f0-9]{24})$/i);
		if (userMatch) {
			const target = store.users.find((u) => u._id === userMatch[1]);
			if (!target) return fail(404, "NOT_FOUND");
			if (method === "PATCH") {
				Object.assign(target, postBody);
				return reply(target);
			}
			if (method === "DELETE") {
				target.status = "DELETED";
				return reply({ deleted: true });
			}
		}

		// Admin Categories
		if (apiPath === "/admin/categories" && method === "GET") {
			const search = (url.searchParams.get("search") || "").toLowerCase();
			const status = url.searchParams.get("status") || "";
			const filtered = store.categories.filter((c) => {
				if (status && c.status !== status) return false;
				if (
					search &&
					!c.name.toLowerCase().includes(search) &&
					!c.slug.toLowerCase().includes(search)
				)
					return false;
				return true;
			});
			return reply({
				items: filtered,
				pagination: { total: filtered.length, page: 1, pages: 1 },
			});
		}
		if (apiPath === "/admin/categories" && method === "POST") {
			const created = {
				_id: "51a110ca1d1c700000000029",
				name: postBody.name,
				slug: postBody.slug,
				description: postBody.description || "",
				sortOrder: postBody.sortOrder ?? 0,
				wordCount: 0,
				status: postBody.status || "ACTIVE",
			};
			store.categories.push(created);
			return reply(created, 201);
		}
		const catMatch = apiPath.match(/^\/admin\/categories\/([a-f0-9]{24})$/i);
		if (catMatch) {
			const target = store.categories.find((c) => c._id === catMatch[1]);
			if (!target) return fail(404, "NOT_FOUND");
			if (method === "PATCH") {
				Object.assign(target, postBody);
				return reply(target);
			}
			if (method === "DELETE") {
				store.categories = store.categories.filter(
					(c) => c._id !== catMatch[1],
				);
				return reply({ deleted: true });
			}
		}

		// Admin Dictionary
		if (apiPath === "/admin/dictionary" && method === "GET") {
			const search = (url.searchParams.get("search") || "").toLowerCase();
			const status = url.searchParams.get("status") || "";
			const filtered = store.dictionary.filter((d) => {
				if (status && d.status !== status) return false;
				if (search && !d.word.toLowerCase().includes(search)) return false;
				return true;
			});
			return reply({
				items: filtered,
				pagination: { total: filtered.length, page: 1, pages: 1 },
			});
		}
		if (apiPath === "/admin/dictionary" && method === "POST") {
			const catObj = store.categories.find(
				(c) => c._id === postBody.categoryId,
			) || {
				_id: postBody.categoryId,
				name: "Từ điển ký hiệu",
			};
			createdDictSeq += 1;
			const created = {
				_id: `51a110ca1d1c700000000${String(38 + createdDictSeq).padStart(3, "0")}`,
				word: postBody.word,
				definition: postBody.definition,
				categoryId: { _id: catObj._id, name: catObj.name },
				difficulty: postBody.difficulty || "BEGINNER",
				status: postBody.status || "DRAFT",
				videoUrl: postBody.videoUrl,
				thumbnailUrl: postBody.thumbnailUrl || "",
				usageExample: postBody.usageExample || "",
				tags: postBody.tags || [],
			};
			store.dictionary.unshift(created);
			return reply(created, 201);
		}
		const dictMatch = apiPath.match(/^\/admin\/dictionary\/([a-f0-9]{24})$/i);
		if (dictMatch) {
			const target = store.dictionary.find((d) => d._id === dictMatch[1]);
			if (!target) return fail(404, "NOT_FOUND");
			if (method === "PATCH") {
				Object.assign(target, postBody);
				return reply(target);
			}
			if (method === "DELETE") {
				store.dictionary = store.dictionary.filter(
					(d) => d._id !== dictMatch[1],
				);
				return reply({ deleted: true });
			}
		}

		// Admin Sessions
		if (apiPath === "/admin/sessions" && method === "GET") {
			return reply({
				sessions: store.sessions,
				pagination: { total: store.sessions.length, page: 1, pages: 1 },
			});
		}
		const sessMatch = apiPath.match(/^\/admin\/sessions\/([a-f0-9]{24})$/i);
		if (sessMatch && method === "DELETE") {
			store.sessions = store.sessions.filter((s) => s._id !== sessMatch[1]);
			return reply({ revoked: true });
		}

		// Admin Collections Moderation
		if (apiPath === "/admin/collections" && method === "GET") {
			const search = (url.searchParams.get("search") || "").toLowerCase();
			const status = url.searchParams.get("status") || "ALL";
			const filtered = store.collections.filter((c) => {
				if (status !== "ALL" && c.moderationState !== status) return false;
				if (search && !c.name.toLowerCase().includes(search)) return false;
				return true;
			});
			return reply({
				items: filtered,
				pagination: { total: filtered.length, page: 1, pages: 1 },
			});
		}
		const colDetailMatch = apiPath.match(
			/^\/admin\/collections\/([a-f0-9]{24})$/i,
		);
		if (colDetailMatch && method === "GET") {
			const target = store.collections.find(
				(c) => c._id === colDetailMatch[1],
			);
			if (!target) return fail(404, "NOT_FOUND");
			return reply({
				collection: target,
				items: target.words || [],
				pagination: {
					total: (target.words || []).length,
					page: 1,
					pages: 1,
				},
			});
		}
		const colReportsMatch = apiPath.match(
			/^\/admin\/collections\/([a-f0-9]{24})\/reports$/i,
		);
		if (colReportsMatch && method === "GET") {
			const status = url.searchParams.get("status") || "ALL";
			const filtered = store.reports.filter(
				(r) => status === "ALL" || !status || r.status === status,
			);
			return reply({
				items: filtered,
				pagination: { total: filtered.length, page: 1, pages: 1 },
			});
		}
		const colHistoryMatch = apiPath.match(
			/^\/admin\/collections\/([a-f0-9]{24})\/history$/i,
		);
		if (colHistoryMatch && method === "GET") {
			return reply({
				items: store.history,
				pagination: { total: store.history.length, page: 1, pages: 1 },
			});
		}
		const colModMatch = apiPath.match(
			/^\/admin\/collections\/([a-f0-9]{24})\/moderation$/i,
		);
		if (colModMatch && method === "POST") {
			if (store.forceConflictOnce) {
				store.forceConflictOnce = false;
				return fail(409, "CONFLICT", "State changed");
			}
			const target = store.collections.find((c) => c._id === colModMatch[1]);
			if (!target) return fail(404, "NOT_FOUND");
			const prev = target.moderationState;
			target.moderationState = postBody.state;
			target.moderationReason = postBody.reason;
			target.moderationVersion = (target.moderationVersion || 0) + 1;
			store.history.unshift({
				_id: "51a110ca1d1c700000000079",
				action: "COLLECTION_MODERATION",
				from: prev,
				to: postBody.state,
				reason: postBody.reason,
				actorName: authUser.displayName,
				actorRole: authUser.role,
				createdAt: new Date().toISOString(),
			});
			return reply({ collection: target });
		}
		const colResolveMatch = apiPath.match(
			/^\/admin\/collections\/([a-f0-9]{24})\/reports\/([a-f0-9]{24})\/resolve$/i,
		);
		if (colResolveMatch && method === "POST") {
			const report = store.reports.find((r) => r._id === colResolveMatch[2]);
			if (!report) return fail(404, "NOT_FOUND");
			report.status = postBody.status;
			report.resolution = postBody.reason;
			store.history.unshift({
				_id: "51a110ca1d1c700000000078",
				action: "COLLECTION_REPORT_RESOLVE",
				to: postBody.status,
				reason: postBody.reason,
				actorName: authUser.displayName,
				actorRole: authUser.role,
				createdAt: new Date().toISOString(),
			});
			return reply({ report });
		}

		return reply({ items: [], unread: 0 });
	});

	const page = await context.newPage();
	page.setDefaultTimeout(90_000); // cold dev routes compile on first visit
	page.on("pageerror", (e) => errors.push(String(e)));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return { page, context, requests, errors };
}

async function run() {
	fs.mkdirSync(imageDir, { recursive: true });
	// PORT7_ORIGIN reuses an already running (warm) Next dev listener instead of spawning one.
	const nextPort = process.env.PORT7_ORIGIN ? 0 : await findFreePort();
	const site = process.env.PORT7_ORIGIN || `http://127.0.0.1:${nextPort}`;
	const nextBin = require.resolve(
		path.join(root, "node_modules/next/dist/bin/next"),
	);
	const cleanEnv = { ...process.env };
	delete cleanEnv.TURBOPACK_DEV;
	delete cleanEnv.TURBOPACK_BUILD;
	const next = process.env.PORT7_ORIGIN ? undefined : spawn(
		process.execPath,
		[nextBin, "dev", "--hostname", "127.0.0.1", "--port", String(nextPort)],
		{
			cwd: path.join(root, "apps/website"),
			stdio: "inherit",
			windowsHide: true,
			env: {
				...cleanEnv,
				NODE_ENV: "development",
				API_INTERNAL_ORIGIN: site,
				WEBSITE_CANONICAL_ORIGIN: site,
				WEBSITE_INDEXABLE: "false",
			},
		},
	);

	let browser;
	try {
		await waitFor(`${site}/health`);
		browser = await chromium.launch({
			headless: true,
			executablePath: chrome,
		});

		const store = createFixtureStore();
		const adminUser = store.users[0];
		const regularUser = store.users[2];
		const limitedStaffUser = {
			_id: staffId,
			displayName: "Biên tập viên QA",
			email: "qa-staff@signvoice.test",
			role: "STAFF",
			isGuest: false,
			customRoleId: roleEditorId,
			customRoleName: "Biên tập viên",
			permissions: [
				"staff:access",
				"dictionary:read",
				"dictionary:write",
				"categories:read",
				"collections:read",
			],
		};

		// 1. Role-based access control: USER is blocked on all 6 Stage 2 routes
		{
			const { page, context, errors } = await createAuthedContext(
				browser,
				store,
				{ authUser: regularUser },
			);
			for (const [routePath, testId] of [
				["/app/quan-tri/tai-khoan", "admin-resource-unauthorized"],
				["/app/quan-tri/vai-tro", "admin-resource-unauthorized"],
				["/app/quan-tri/tu-dien", "admin-resource-unauthorized"],
				["/app/quan-tri/danh-muc", "admin-resource-unauthorized"],
				["/app/quan-tri/phien-dang-nhap", "admin-resource-unauthorized"],
				["/app/quan-tri/bo-suu-tap", "collection-moderation-unauthorized"],
			]) {
				await page.goto(`${site}${routePath}`);
				await page.getByTestId(testId).waitFor();
				await checkContrast(page);
			}
			assert.deepEqual(errors, []);
			await context.close();
		}

		// 2. Role-based access control: STAFF without admin:access is blocked from users, roles, sessions,
		//    can read categories (no add button without categories:write), can edit DRAFT dictionary but not PUBLISHED without content:publish,
		//    can read collections but cannot see moderation buttons without collections:moderate.
		{
			const { page, context, errors } = await createAuthedContext(
				browser,
				store,
				{ authUser: limitedStaffUser },
			);
			for (const adminOnlyPath of [
				"/app/quan-tri/tai-khoan",
				"/app/quan-tri/vai-tro",
				"/app/quan-tri/phien-dang-nhap",
			]) {
				await page.goto(`${site}${adminOnlyPath}`);
				await page.getByTestId("admin-resource-unauthorized").waitFor();
			}

			// Categories: read-only for limitedStaffUser
			await page.goto(`${site}/app/quan-tri/danh-muc`);
			await page.getByTestId("admin-resource-items").waitFor();
			assert.equal(await page.getByTestId("admin-resource-add").count(), 0);
			assert.equal(
				await page.getByTestId(`admin-actions-${catId1}`).count(),
				0,
			);

			// Dictionary: can create & edit DRAFT (dictId2), but cannot edit/delete PUBLISHED (dictId1) without content:publish
			await page.goto(`${site}/app/quan-tri/tu-dien`);
			await page.getByTestId("admin-resource-items").waitFor();
			assert.equal(await page.getByTestId("admin-resource-add").count(), 1);
			assert.equal(
				await page.getByTestId(`admin-actions-${dictId1}`).count(),
				0,
				"STAFF without content:publish must not edit PUBLISHED dictionary entry",
			);
			assert.equal(
				await page.getByTestId(`admin-actions-${dictId2}`).count(),
				1,
				"STAFF with dictionary:write can edit DRAFT dictionary entry",
			);

			// Collections: can read detail, cannot see moderation action buttons without collections:moderate
			await page.goto(`${site}/app/quan-tri/bo-suu-tap/${colId1}`);
			await page.getByTestId("collection-moderation-detail").waitFor();
			await page.getByTestId("collection-moderation-header").waitFor();
			assert.equal(
				await page.getByTestId("collection-moderation-actions").count(),
				0,
			);
			assert.deepEqual(errors, []);
			await context.close();
		}

		// 3. ADMIN full Stage 2 E2E + AFTER screenshots
		{
			const { page, context, requests, errors } = await createAuthedContext(
				browser,
				store,
				{ authUser: adminUser },
			);

			// 3a. Users (/app/quan-tri/tai-khoan) + AdminEditor + AdminPasswordDialog
			await page.goto(`${site}/app/quan-tri/tai-khoan`);
			await page.getByTestId("admin-resource-items").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-users-list-next-desktop-light.png",
				),
			});

			await page.setViewportSize({ width: 390, height: 844 });
			await page.emulateMedia({ colorScheme: "dark" });
			await page.getByTestId("admin-resource-items").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-users-list-next-mobile-dark.png",
				),
			});

			await page.setViewportSize({ width: 1440, height: 900 });
			await page.emulateMedia({ colorScheme: "light" });
			await page.getByTestId("admin-resource-items").waitFor();

			// Verify inline status filter dropdown opens right below button (no modal dialog)
			await page.getByTestId("admin-resource-status-filter").click();
			await page.getByTestId("admin-resource-status-filter-option-ACTIVE").waitFor();
			assert.equal(
				await page.locator('[role="dialog"]').count(),
				0,
				"Status filter must open inline popover, not modal dialog",
			);
			await page.keyboard.press("Escape");

			// The own admin account has no password reset or delete action; a guest has no password reset
			await page.getByTestId(`admin-action-edit-${adminId}`).waitFor();
			assert.equal(
				await page.getByTestId(`admin-action-password-${adminId}`).count(),
				0,
			);
			assert.equal(
				await page.getByTestId(`admin-action-delete-${adminId}`).count(),
				0,
			);

			await page.getByTestId(`admin-action-edit-${guestId}`).waitFor();
			assert.equal(
				await page.getByTestId(`admin-action-password-${guestId}`).count(),
				0,
			);

			// Open AdminPasswordDialog for userId
			await page.getByTestId(`admin-action-password-${userId}`).click();
			await page.getByTestId("admin-password-dialog").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-users-password-dialog-next-desktop-light.png",
				),
			});

			// Validate password dialog rules & ensure password is never logged or persisted
			await page.getByTestId("admin-reset-password-input").fill("short");
			await page.getByTestId("admin-reset-submit").click();
			await page.getByTestId("admin-reset-password-error").waitFor();
			assert.equal(
				await page.getByTestId("admin-reset-password-error").textContent(),
				"Mật khẩu cần ít nhất 8 ký tự.",
			);
			const secretPass = "NewPass987654";
			await page.getByTestId("admin-reset-password-input").fill(secretPass);
			await page.getByTestId("admin-reset-repeat-input").fill(secretPass);
			await page.getByTestId("admin-reset-submit").click();
			await page
				.getByTestId("admin-password-dialog")
				.waitFor({ state: "detached" });

			const passPost = requests.find(
				(r) =>
					r.path === `/admin/users/${userId}/password` && r.method === "POST",
			);
			assert.ok(passPost, "Password reset POST must be called");
			assert.deepEqual(passPost.body, { newPassword: secretPass });
			const leakedInStorage = await page.evaluate(
				(secret) =>
					JSON.stringify([
						{ ...localStorage },
						{ ...sessionStorage },
						document.cookie,
					]).includes(secret),
				secretPass,
			);
			assert.equal(
				leakedInStorage,
				false,
				"Password must never be stored in browser storage or cookies",
			);
			assert.equal(
				errors.join(" ").includes(secretPass),
				false,
				"Password must never be logged to console",
			);

			// Open Users Editor (create)
			await page.getByTestId("admin-resource-add").click();
			await page.getByTestId("admin-editor-users").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-users-editor-next-desktop-light.png",
				),
			});
			await page.getByTestId("admin-editor-back").click();
			await page.getByTestId("admin-resource-items").waitFor();

			// 3b. Roles (/app/quan-tri/vai-tro) + permission detail + Role Editor
			await page.goto(`${site}/app/quan-tri/vai-tro`);
			await page.getByTestId("admin-resource-items").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-roles-list-next-desktop-light.png",
				),
			});

			await page.setViewportSize({ width: 390, height: 844 });
			await page.emulateMedia({ colorScheme: "dark" });
			await page.getByTestId("admin-resource-items").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-roles-list-next-mobile-dark.png",
				),
			});

			await page.setViewportSize({ width: 1440, height: 900 });
			await page.emulateMedia({ colorScheme: "light" });
			await page.getByTestId("admin-resource-items").waitFor();

			// A role opens beside the list, without a dialog. System roles have no actions.
			await page.getByTestId(`admin-item-${roleAdminId}`).click();
			await page.getByTestId("admin-role-detail").waitFor();
			assert.equal(await page.locator("[role=dialog]").count(), 0);
			assert.equal(
				await page.getByTestId(`admin-action-edit-${roleAdminId}`).count(),
				0,
			);
			await checkContrast(page);

			// Open Roles Editor (edit custom role)
			await page.getByTestId(`admin-item-${roleEditorId}`).click();
			await page.getByTestId(`admin-action-edit-${roleEditorId}`).click();
			await page.getByTestId("admin-editor-roles").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-roles-editor-next-desktop-light.png",
				),
			});
			await page.getByTestId("admin-editor-submit").click();
			await page.getByTestId("admin-resource-items").waitFor();

			// 3c. Dictionary (/app/quan-tri/tu-dien) + status filter + redesigned 2-col editor + bulk CSV import (UI3-C)
			await page.goto(`${site}/app/quan-tri/tu-dien`);
			await page.getByTestId("admin-resource-items").waitFor();
			await checkContrast(page);
			await runAxe(page, "dict-list-desktop-light");
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-dictionary-list-next-desktop-light.png",
				),
			});

			await page.setViewportSize({ width: 390, height: 844 });
			await page.emulateMedia({ colorScheme: "dark" });
			await page.getByTestId("admin-resource-items").waitFor();
			await checkContrast(page);
			await runAxe(page, "dict-list-mobile-dark");
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-dictionary-list-next-mobile-dark.png",
				),
			});

			await page.setViewportSize({ width: 1440, height: 900 });
			await page.emulateMedia({ colorScheme: "light" });
			await page.getByTestId("admin-resource-items").waitFor();

			// Edit existing word: verify 2-column layout, media preview, sticky footer
			await page.getByTestId(`admin-action-edit-${dictId1}`).click();
			await page.getByTestId("admin-editor-dictionary").waitFor();
			await page.getByTestId("admin-dict-editor-grid").waitFor();
			await page.getByTestId("admin-dict-media-preview").waitFor();
			await page.getByTestId("admin-editor-sticky-bar").waitFor();
			await checkContrast(page);
			await runAxe(page, "dict-edit-desktop-light");
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-dictionary-editor-next-desktop-light.png",
				),
			});
			await page.getByTestId("admin-editor-back").click();
			await page.getByTestId("admin-resource-items").waitFor();

			// Add new word: test inline blur validation, video preview, "Lưu và thêm từ khác", Ctrl+Enter shortcut
			await page.getByTestId("admin-resource-add").click();
			await page.getByTestId("admin-editor-dictionary").waitFor();
			await page.getByTestId("admin-editor-save-and-new").waitFor();

			// Verify 2-column desktop layout & capture UI3-C editor screenshots (dark/light, 1440/390)
			const gridCols = await page
				.getByTestId("admin-dict-editor-grid")
				.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
			assert.equal(gridCols, 2, "Dictionary editor must use 2 columns on desktop");

			await page.emulateMedia({ colorScheme: "dark" });
			await checkContrast(page);
			await runAxe(page, "dict-add-desktop-dark");
			await page.screenshot({
				path: path.join(imageDir, "UI3-C-dict-editor-desktop-dark.png"),
			});

			await page.emulateMedia({ colorScheme: "light" });
			await checkContrast(page);
			await runAxe(page, "dict-add-desktop-light");
			await page.screenshot({
				path: path.join(imageDir, "UI3-C-dict-editor-desktop-light.png"),
			});

			await page.setViewportSize({ width: 390, height: 844 });
			await page.emulateMedia({ colorScheme: "dark" });
			await checkContrast(page);
			await runAxe(page, "dict-add-mobile-dark");
			await page.screenshot({
				path: path.join(imageDir, "UI3-C-dict-editor-mobile-dark.png"),
			});

			await page.emulateMedia({ colorScheme: "light" });
			await checkContrast(page);
			await page.screenshot({
				path: path.join(imageDir, "UI3-C-dict-editor-mobile-light.png"),
			});

			await page.setViewportSize({ width: 1440, height: 900 });

			// Inline validation on blur
			await page.getByTestId("admin-field-definition").fill("abc");
			await page.getByTestId("admin-field-definition").blur();
			await page.getByTestId("admin-error-definition").waitFor();

			// Fill valid form, pick INTERMEDIATE difficulty, click "Lưu và thêm từ khác"
			await page.getByTestId("admin-field-word").fill("chào buổi tối");
			await page
				.getByTestId("admin-field-definition")
				.fill("Lời chào lịch sự vào buổi tối.");
			await page
				.getByTestId("admin-field-videoUrl")
				.fill("/sign-media/chao-buoi-toi.mp4");
			await page.getByTestId("admin-field-difficulty").click();
			await page
				.getByTestId("admin-field-difficulty-option-INTERMEDIATE")
				.click();
			// Video preview appears for valid /sign-media/ URL
			await page
				.getByTestId("admin-dict-media-preview")
				.locator("video")
				.waitFor();

			const postsBeforeSaveAndNew = requests.filter(
				(r) => r.path === "/admin/dictionary" && r.method === "POST",
			).length;
			await page.getByTestId("admin-editor-save-and-new").click();
			await page.waitForFunction(
				() =>
					document.querySelector('[data-testid="admin-field-word"]')?.value ===
					"",
			);
			const postsAfterSaveAndNew = requests.filter(
				(r) => r.path === "/admin/dictionary" && r.method === "POST",
			).length;
			assert.equal(postsAfterSaveAndNew, postsBeforeSaveAndNew + 1);
			// Difficulty kept as Trung bình & focus returned to word field
			assert.match(
				await page.getByTestId("admin-field-difficulty").textContent(),
				/Trung bình/,
			);
			const activeTestId = await page.evaluate(() =>
				document.activeElement?.getAttribute("data-testid"),
			);
			assert.equal(activeTestId, "admin-field-word");

			// Fill second word and save with Ctrl+Enter
			await page.getByTestId("admin-field-word").fill("ngủ ngon");
			await page
				.getByTestId("admin-field-definition")
				.fill("Lời chúc ngủ ngon vào cuối ngày.");
			await page
				.getByTestId("admin-field-videoUrl")
				.fill("/sign-media/ngu-ngon.mp4");
			await page.getByTestId("admin-field-word").press("Control+Enter");
			await page.getByTestId("admin-resource-items").waitFor();
			assert.equal(
				requests.filter(
					(r) => r.path === "/admin/dictionary" && r.method === "POST",
				).length,
				postsAfterSaveAndNew + 1,
			);

			// Bulk CSV Import E2E: half valid, half invalid (missing category + duplicate + formula)
			await page.getByTestId("admin-dictionary-import").click();
			await page.getByTestId("dict-import-dialog").waitFor();

			// Template: a category created after the dialog opened is already in the downloaded dropdown list
			store.categories.push({
				_id: "51a110ca1d1c7000000000f1",
				name: "Gia đình & bạn bè",
				slug: "gia-dinh-ban-be",
				status: "ACTIVE",
			});
			const templateButton = page.getByTestId("dict-import-template-xlsx");
			await runAxe(page, "dict-import-template-desktop-light");
			await page.screenshot({
				path: path.join(imageDir, "UI6-B-dict-import-desktop-light.png"),
			});
			await page.emulateMedia({ colorScheme: "dark" });
			await page.setViewportSize({ width: 393, height: 852 });
			await checkContrast(page);
			const templateBox = await templateButton.boundingBox();
			assert.ok(templateBox.height >= 44, `template button ${templateBox.height}px`);
			await page.screenshot({
				path: path.join(imageDir, "UI6-B-dict-import-mobile-dark.png"),
			});
			await page.setViewportSize({ width: 1440, height: 900 });
			await page.emulateMedia({ colorScheme: "light" });
			const [templateDownload] = await Promise.all([
				page.waitForEvent("download"),
				templateButton.click(),
			]);
			assert.equal(
				templateDownload.suggestedFilename(),
				"mau-nhap-tu-dien-signvoice.xlsx",
			);
			const templateBytes = fs.readFileSync(await templateDownload.path());
			const templateXml = templateBytes.toString("utf8"); // stored ZIP, so the XML is readable
			assert.ok(templateXml.includes("Gia đình &amp; bạn bè"));
			assert.ok(!templateXml.includes("Giao tiếp hằng ngày")); // archived category
			assert.ok(templateXml.includes("'Danh sách'!$A$3:$A$4"));
			await page.getByTestId("dict-import-file-input").setInputFiles({
				name: "mau-nhap-tu-dien-signvoice.xlsx",
				mimeType:
					"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
				buffer: templateBytes,
			});
			await page.getByTestId("dict-import-preview").waitFor();
			assert.match(
				await page.getByTestId("dict-import-tab-valid").textContent(),
				/Hợp lệ \(2\)/,
			);
			await page.screenshot({
				path: path.join(imageDir, "UI6-B-dict-import-template-roundtrip.png"),
			});

			const sampleCsv =
				"\uFEFFTừ/cụm từ,Định nghĩa,Danh mục,Độ khó,URL video,URL ảnh,Từ khóa,Ví dụ,Trạng thái\r\n" +
				'"xin lỗi, bạn","Lời xin lỗi lịch sự, dùng khi mắc lỗi.",Từ điển ký hiệu,Cơ bản,/sign-media/xin-loi.mp4,,lịch sự,"Xin lỗi, tôi đến muộn.",Đã xuất bản\r\n' +
				"cảm ơn bạn,Biểu thị lòng biết ơn chân thành.,Từ điển ký hiệu,Trung bình,https://signvoice.test/sign-media/cam-on.mp4,,,Cảm ơn bạn nhiều.,Chưa xuất bản\r\n" +
				"từ lỗi danh mục,Định nghĩa đủ dài nhưng sai danh mục.,Danh mục không tồn tại,Cơ bản,/sign-media/loi.mp4,,,,\r\n" +
				"=SUM(1;2),Ô công thức phải bị chặn.,Từ điển ký hiệu,Cơ bản,http://insecure.invalid/bad.mp4,,,,\r\n";

			await page.getByTestId("dict-import-file-input").setInputFiles({
				name: "mau-kiem-thu.csv",
				mimeType: "text/csv",
				buffer: Buffer.from(sampleCsv, "utf8"),
			});

			await page
				.getByTestId("dict-import-tab-all")
				.filter({ hasText: "Tất cả (4)" })
				.waitFor();
			assert.match(
				await page.getByTestId("dict-import-tab-valid").textContent(),
				/Hợp lệ \(2\)/,
			);
			assert.match(
				await page.getByTestId("dict-import-tab-error").textContent(),
				/Lỗi \(2\)/,
			);

			await checkContrast(page);
			await runAxe(page, "dict-import-preview-desktop-light");
			await page.screenshot({
				path: path.join(imageDir, "UI3-C-dict-import-preview-desktop-light.png"),
			});

			await page.emulateMedia({ colorScheme: "dark" });
			await checkContrast(page);
			await runAxe(page, "dict-import-preview-desktop-dark");
			await page.screenshot({
				path: path.join(imageDir, "UI3-C-dict-import-preview-desktop-dark.png"),
			});

			await page.setViewportSize({ width: 390, height: 844 });
			await checkContrast(page);
			await page.screenshot({
				path: path.join(imageDir, "UI3-C-dict-import-preview-mobile-dark.png"),
			});

			await page.setViewportSize({ width: 1440, height: 900 });
			await page.emulateMedia({ colorScheme: "light" });

			// Quick inline fix on row 4 (the missing-category row: header=1, valid=2,3, error=4,5)
			await page.getByTestId("dict-import-edit-btn-4").click();
			await page.getByTestId("dict-import-inline-editor").waitFor();
			await page.getByTestId("dict-import-edit-category").click();
			await page
				.getByTestId("dict-import-edit-category-option-Từ điển ký hiệu")
				.click();
			await page.getByTestId("dict-import-inline-save").click();
			assert.match(
				await page.getByTestId("dict-import-tab-valid").textContent(),
				/Hợp lệ \(3\)/,
			);
			assert.match(
				await page.getByTestId("dict-import-tab-error").textContent(),
				/Lỗi \(1\)/,
			);

			// Submit the 3 valid rows while 1 invalid row remains
			const postsBeforeBulk = requests.filter(
				(r) => r.path === "/admin/dictionary" && r.method === "POST",
			).length;
			await page.getByTestId("dict-import-submit").click();
			await page.getByTestId("dict-import-summary").waitFor();
			const summaryText = await page
				.getByTestId("dict-import-summary")
				.textContent();
			assert.match(summaryText, /Đã thêm 3/);
			assert.match(summaryText, /Lỗi 1/);
			await page.getByTestId("dict-import-download-errors").waitFor();
			assert.equal(
				requests.filter(
					(r) => r.path === "/admin/dictionary" && r.method === "POST",
				).length,
				postsBeforeBulk + 3,
			);

			await checkContrast(page);
			await page.screenshot({
				path: path.join(imageDir, "UI3-C-dict-import-result-desktop-light.png"),
			});

			await page.getByTestId("dict-import-close-footer").click();
			await page
				.getByTestId("dict-import-dialog")
				.waitFor({ state: "detached" });
			await page.getByTestId("admin-resource-items").waitFor();

			// 3d. Categories (/app/quan-tri/danh-muc) + editor
			await page.goto(`${site}/app/quan-tri/danh-muc`);
			await page.getByTestId("admin-resource-items").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-categories-list-next-desktop-light.png",
				),
			});

			await page.setViewportSize({ width: 390, height: 844 });
			await page.emulateMedia({ colorScheme: "dark" });
			await page.getByTestId("admin-resource-items").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-categories-list-next-mobile-dark.png",
				),
			});

			await page.setViewportSize({ width: 1440, height: 900 });
			await page.emulateMedia({ colorScheme: "light" });
			await page.getByTestId("admin-resource-items").waitFor();

			await page.getByTestId(`admin-action-edit-${catId1}`).click();
			await page.getByTestId("admin-editor-categories").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-categories-editor-next-desktop-light.png",
				),
			});
			await page.getByTestId("admin-editor-back").click();
			await page.getByTestId("admin-resource-items").waitFor();

			// 3e. Sessions (/app/quan-tri/phien-dang-nhap) + revoke confirmation dialog
			await page.goto(`${site}/app/quan-tri/phien-dang-nhap`);
			await page.getByTestId("admin-resource-items").waitFor();
			assert.equal(await page.getByTestId("admin-resource-add").count(), 0);
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-sessions-list-next-desktop-light.png",
				),
			});

			await page.setViewportSize({ width: 390, height: 844 });
			await page.emulateMedia({ colorScheme: "dark" });
			await page.getByTestId("admin-resource-items").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-sessions-list-next-mobile-dark.png",
				),
			});

			await page.setViewportSize({ width: 1440, height: 900 });
			await page.emulateMedia({ colorScheme: "light" });
			await page.getByTestId("admin-resource-items").waitFor();
			await page.getByTestId(`admin-action-delete-${sessionId2}`).click();
			await page.getByTestId("admin-delete-dialog").waitFor();
			await checkContrast(page);
			await page.getByTestId("admin-delete-confirm").click();
			await page
				.getByTestId(`admin-item-${sessionId2}`)
				.waitFor({ state: "detached" });

			// 3f. Collection Moderation (/app/quan-tri/bo-suu-tap & /app/quan-tri/bo-suu-tap/[id])
			await page.goto(`${site}/app/quan-tri/bo-suu-tap`);
			await page.getByTestId("collection-moderation-list").waitFor();
			await page.getByTestId("collection-moderation-items").waitFor();
			await page
				.getByTestId(`collection-item-${colId1}`)
				.locator("canvas:not([hidden])")
				.waitFor();
			assert.equal(
				await page
					.getByTestId(`collection-item-${colId2}`)
					.getByTestId("collection-avatar-placeholder")
					.textContent(),
				"T",
			);
			assert.equal(
				await page.locator('[data-testid="collection-list-avatar"] img').count(),
				0,
				"Inline data:image avatars must render via canvas or placeholder, never broken img",
			);
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-collections-list-next-desktop-light.png",
				),
			});

			await page.setViewportSize({ width: 390, height: 844 });
			await page.emulateMedia({ colorScheme: "dark" });
			await page.getByTestId("collection-moderation-items").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-collections-list-next-mobile-dark.png",
				),
			});

			await page.setViewportSize({ width: 1440, height: 900 });
			await page.emulateMedia({ colorScheme: "light" });
			await page.getByTestId(`collection-item-${colId1}`).click();
			await page.waitForURL(`${site}/app/quan-tri/bo-suu-tap/${colId1}`);
			await page.getByTestId("collection-moderation-detail").waitFor();
			await page.getByTestId("collection-moderation-header").waitFor();
			await page
				.getByTestId("collection-detail-avatar")
				.locator("canvas:not([hidden])")
				.waitFor();
			assert.equal(
				await page.locator('[data-testid="collection-detail-avatar"] img').count(),
				0,
			);
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-collections-detail-next-desktop-light.png",
				),
			});

			await page.setViewportSize({ width: 390, height: 844 });
			await page.emulateMedia({ colorScheme: "dark" });
			await page.getByTestId("collection-moderation-header").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-collections-detail-next-mobile-dark.png",
				),
			});

			await page.setViewportSize({ width: 1440, height: 900 });
			await page.emulateMedia({ colorScheme: "light" });
			await page.getByTestId("collection-moderation-header").waitFor();

			// Open ModerationReasonDialog (Ẩn khỏi khám phá) + test 409 conflict + test valid submission
			await page.getByTestId("collection-action-hide").click();
			await page.getByTestId("moderation-reason-dialog").waitFor();
			await checkContrast(page);
			await page.screenshot({
				path: path.join(
					imageDir,
					"NEXT-PORT-7-collections-reason-dialog-next-desktop-light.png",
				),
			});

			// Validation: < 5 chars
			await page.getByTestId("moderation-reason-input").fill("abc");
			await page.getByTestId("moderation-reason-submit").click();
			await page.getByTestId("moderation-reason-error").waitFor();
			assert.equal(
				await page.getByTestId("moderation-reason-error").textContent(),
				"Nhập lý do rõ ràng, ít nhất 5 ký tự.",
			);

			// 409 conflict handling
			store.forceConflictOnce = true;
			await page
				.getByTestId("moderation-reason-input")
				.fill("Tạm ẩn để kiểm tra từ trong bộ sưu tập.");
			await page.getByTestId("moderation-reason-submit").click();
			await page.getByTestId("moderation-reason-error").waitFor();
			assert.match(
				await page.getByTestId("moderation-reason-error").textContent(),
				/Bộ hoặc báo cáo đã thay đổi/,
			);
			await page.getByTestId("moderation-reason-cancel").click();
			await page
				.getByTestId("moderation-reason-dialog")
				.waitFor({ state: "detached" });

			// Re-open and submit cleanly
			await page.getByTestId("collection-action-hide").click();
			await page.getByTestId("moderation-reason-dialog").waitFor();
			await page
				.getByTestId("moderation-reason-input")
				.fill("Tạm ẩn để kiểm tra từ trong bộ sưu tập.");
			await page.getByTestId("moderation-reason-submit").click();
			await page
				.getByTestId("moderation-reason-dialog")
				.waitFor({ state: "detached" });
			await page.getByTestId("collection-action-restore").waitFor();

			// Reports tab -> resolve open report
			await page.getByTestId("collection-panel-1").click();
			await page.getByTestId("collection-reports-list").waitFor();
			await checkContrast(page);
			await page.getByTestId(`report-resolve-${reportId1}`).click();
			await page.getByTestId("moderation-reason-dialog").waitFor();
			await page
				.getByTestId("moderation-reason-input")
				.fill("Đã ẩn bộ sưu tập để chủ bộ chỉnh sửa lại nội dung.");
			await page.getByTestId("moderation-reason-submit").click();
			await page
				.getByTestId("moderation-reason-dialog")
				.waitFor({ state: "detached" });

			// History tab -> verify recorded history actions
			await page.getByTestId("collection-panel-2").click();
			await page.getByTestId("collection-history-list").waitFor();
			await checkContrast(page);
			const historyText = await page
				.getByTestId("collection-history-list")
				.textContent();
			assert.match(historyText, /Xử lý báo cáo: Đã xử lý/);
			assert.match(historyText, /Cho phép chia sẻ → Ẩn khỏi khám phá/);

			// The deliberate 409 conflict above is logged once by the browser.
			assert.deepEqual(errors.filter((e) => !/status of 409/.test(e)), []);
			await context.close();
		}

		console.log(
			"PASS NEXT-PORT-7 E2E (Stage 2 Admin: users/roles/dictionary/categories/sessions list+filter+create+edit+delete, AdminPasswordDialog secrecy, collection moderation list+detail+tabs+409 conflict+report resolution, RBAC, WCAG AA contrast, 0 console errors)",
		);
	} finally {
		if (browser) await browser.close();
		if (next && next.exitCode === null) {
			next.kill();
			await once(next, "exit").catch(() => {});
		}
	}
}

run().catch((err) => {
	console.error(err);
	process.exitCode = 1;
});
