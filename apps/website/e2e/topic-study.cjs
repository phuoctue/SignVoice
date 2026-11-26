// Run against a built local Next app. API fixtures never write to the local database.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.W3_PLAYWRIGHT || "playwright");
const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3002";
const topic = "1123456789abcdef01234567";
const user = "2123456789abcdef01234567";
const names = ["Xin chào", "Cảm ơn", "Xin lỗi", "Bạn tên gì?", "Bạn khỏe không?", "Bạn ở đâu?", "Bạn làm nghề gì?", "Bạn bao nhiêu tuổi?", "Bạn thích gì?", "Bạn đang làm gì?", "Hẹn gặp lại", "Tạm biệt"];
const words = names.map((word, index) => ({ _id: (index + 1).toString(16).padStart(24, "0"), word, definition: `Nội dung ${word}`, notes: "Quan sát chuyển động trong video mẫu.", imageUrls: [], videoUrl: `/sign-media/${(index + 1).toString(16).padStart(64, "0")}.mp4`, stage: "LEARNING" }));
let enrolled = false;
let failSave = false;
let writes = 0;
let starts = 0;

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.W3_CHROME });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addInitScript(({ user }) => {
      localStorage.setItem("flutter.user_id", JSON.stringify(user));
      localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
      localStorage.setItem("signvoice.member", JSON.stringify(user));
    }, { user });
    const errors = [];
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/sign-media/*.mp4", (route) => route.fulfill({ contentType: "video/mp4", body: fs.readFileSync(path.join(__dirname, "fixtures/sign.mp4")) }));
    await page.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      const endpoint = url.pathname;
      let data = {};
      if (endpoint.endsWith("/auth/refresh")) data = { accessToken: "fixture-only" };
      else if (endpoint.endsWith("/auth/me")) data = { id: user, displayName: "Người học", isGuest: false, role: "USER" };
      else if (endpoint.endsWith(`/topics/${topic}/start`)) { enrolled = true; starts++; data = { enrolled }; }
      else if (endpoint.endsWith(`/topics/${topic}`)) {
        const current = Number(url.searchParams.get("page") || 1);
        const remembered = words.filter((word) => word.stage === "REMEMBERED").length;
        data = { topic: { _id: topic, name: "Giao tiếp & Câu hỏi", learnerCount: 4 }, enrolled,
          summary: { total: 12, learning: 12 - remembered, remembered, review: 0 },
          items: words.slice((current - 1) * 10, current * 10), pagination: { page: current, pages: 2, total: 12 } };
      } else if (/\/words\/\w+\/progress$/.test(endpoint)) {
        writes++;
        if (failSave) return route.fulfill({ status: 503, json: { success: false } });
        const id = endpoint.split("/").at(-2);
        words.find((word) => word._id === id).stage = route.request().postDataJSON().stage;
      } else if (endpoint.endsWith("/notifications")) data = { items: [], unread: 0 };
      await route.fulfill({ json: { success: true, data } });
    });
    await page.goto(`${site}/app/tu-dien/chu-de/${topic}`);
    await page.getByRole("button", { name: "Bắt đầu học", exact: true }).click();
    await page.waitForURL(`**/dang-hoc?topic=${topic}`);
    await page.getByRole("heading", { name: "Bài 01 – Xin chào", exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: /02 Cảm ơn/ }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "Trang sau", exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "Luyện tập", exact: true }).isDisabled(), true);
    assert.equal(await page.locator(".study-content > :first-child h1").innerText(), "Bài 01 – Xin chào");
    assert.equal(await page.locator(".study-steps li").count(), 4);
    assert.equal(await page.getByRole("heading", { name: "Nội dung ký hiệu", exact: true }).count(), 0);
    assert.equal(starts, 1);
    await page.locator(".study-content video").waitFor();
    failSave = true;
    await page.getByRole("button", { name: "Bài tiếp theo", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: "Chưa lưu được tiến độ" }).waitFor();
    assert.equal(await page.locator(".study-lesson-title h1").innerText(), "Bài 01 – Xin chào");
    failSave = false;
    await page.getByRole("button", { name: "Thử lại", exact: true }).click();
    await page.getByRole("heading", { name: "Bài 02 – Cảm ơn", exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: /03 Xin lỗi/ }).isDisabled(), true);
    assert.equal(writes, 2);
    await page.reload();
    await page.getByRole("heading", { name: "Bài 02 – Cảm ơn", exact: true }).waitFor();
    await page.getByRole("button", { name: /01 Xin chào/ }).click();
    await page.getByRole("heading", { name: "Bài 01 – Xin chào", exact: true }).waitFor();
    assert.equal(writes, 2, "replay must not write progress");
    await page.screenshot({ path: ".runtime/topic-study-desktop.png", fullPage: false });
    for (let index = 0; index < 10; index++) {
      await page.getByRole("button", { name: "Bài tiếp theo", exact: true }).click();
      if (index < 9) await page.getByRole("heading", { name: `Bài ${String(index + 2).padStart(2, "0")} – ${names[index + 1]}`, exact: true }).waitFor();
    }
    await page.getByRole("button", { name: "Luyện tập", exact: true }).click();
    await page.getByRole("heading", { name: "Xin chào", exact: true }).waitFor();
    assert.equal(await page.locator(".study-choice").count(), 4);
    await page.getByRole("button", { name: "Chọn Video A", exact: true }).click();
    assert.equal(await page.locator(".study-drop video").getAttribute("src"), await page.locator(".study-choice video").nth(0).getAttribute("src"));
    await page.getByRole("button", { name: "Kiểm tra đáp án", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Chưa đúng" }).waitFor();
    await page.getByRole("button", { name: "Thử lại", exact: true }).click();
    await page.getByRole("button", { name: "Chọn Video B", exact: true }).click();
    assert.equal(await page.locator(".study-drop video").getAttribute("src"), await page.locator(".study-choice video").nth(1).getAttribute("src"));
    await page.getByRole("button", { name: "Kiểm tra đáp án", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Chính xác" }).waitFor();
    await page.screenshot({ path: ".runtime/topic-matching-desktop.png", fullPage: false });
    await page.getByRole("button", { name: "Câu tiếp theo", exact: true }).click();
    const handle = page.getByRole("button", { name: "Kéo video C", exact: true });
    await page.setViewportSize({ width: 1440, height: 1800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await handle.dragTo(page.locator(".study-drop"));
    assert.equal(await page.locator(".study-drop video").getAttribute("src"), await page.locator(".study-choice video").nth(2).getAttribute("src"));
    assert.equal(await page.getByRole("button", { name: "Kiểm tra đáp án", exact: true }).isEnabled(), true, "native pointer drag selects a video");
    const transfer = await page.evaluateHandle(() => new DataTransfer());
    await handle.dispatchEvent("dragstart", { dataTransfer: transfer });
    await page.locator(".study-drop").dispatchEvent("dragover", { dataTransfer: transfer });
    await page.locator(".study-drop").dispatchEvent("drop", { dataTransfer: transfer });
    await page.getByRole("button", { name: "Kiểm tra đáp án", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Chính xác" }).waitFor();
    for (const choice of ["D", "A", "B"]) {
      await page.getByRole("button", { name: "Câu tiếp theo", exact: true }).click();
      await page.getByRole("button", { name: `Chọn Video ${choice}`, exact: true }).click();
      await page.getByRole("button", { name: "Kiểm tra đáp án", exact: true }).click();
    }
    await page.getByRole("button", { name: "Xem kết quả", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "đúng ngay lần đầu 4/5" }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("heading", { name: "Bài 11 – Hẹn gặp lại", exact: true }).waitFor();
    await page.getByRole("button", { name: "Bài trước", exact: true }).click();
    await page.getByRole("heading", { name: "Bài 10 – Bạn đang làm gì?", exact: true }).waitFor();
    await page.getByRole("button", { name: "Luyện tập", exact: true }).click();
    await page.screenshot({ path: ".runtime/topic-study-mobile.png", fullPage: false });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no mobile horizontal overflow");
    await page.evaluate(() => document.documentElement.dataset.theme = "dark");
    await page.screenshot({ path: ".runtime/topic-study-dark.png", fullPage: false });
    // Continue should scan completed API pages; Previous must land on the actual predecessor.
    words.slice(0, 10).forEach((word) => word.stage = "REMEMBERED");
    await page.reload();
    await page.getByRole("heading", { name: "Bài 11 – Hẹn gặp lại", exact: true }).waitFor();
    await page.getByRole("button", { name: "Bài trước", exact: true }).click();
    await page.getByRole("heading", { name: "Bài 10 – Bạn đang làm gì?", exact: true }).waitFor();
    await page.getByRole("button", { name: "Trang sau", exact: true }).click();
    await page.getByRole("heading", { name: "Bài 11 – Hẹn gặp lại", exact: true }).waitFor();
    await page.getByRole("button", { name: "Bài tiếp theo", exact: true }).click();
    await page.getByRole("heading", { name: "Bài 12 – Tạm biệt", exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS: topic enrollment, real API contract fixtures, save failure/retry/resume, replay, matching select/drop, pagination/previous, mobile/dark, no page errors.");
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
