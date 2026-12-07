const assert = require("node:assert/strict");
const { chromium } = require(process.env.W3_PLAYWRIGHT || "playwright");

// Local browser fixture: no Drive, camera permission, or real account is used.
async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const endpoint = "/api/v1/demo-recordings";
    const word = "ô tô", other = "xe đạp";
    const words = [word, other, ...require("../../../backend/src/config/demo-vocab.json").filter(item => item !== word && item !== other)];
    let rows = [{ id: "a".repeat(24), word, createdAt: new Date().toISOString(), sizeBytes: 204, durationMs: 3000 }];
    let failDelete = false, holdUpload = false, uploadStarted = false, releaseUpload;
    let posts = 0, deletes = 0, videos = 0;
    const counts = () => Object.fromEntries([word, other].map(word => [word, rows.filter(row => row.word === word).length]));
    await page.route("**/api/v1/**", async route => {
      const request = route.request(), url = new URL(request.url());
      const reply = (data, status = 200) => route.fulfill({ status, json: { success: status < 400, data, ...(status >= 400 ? { error: { code: "FIXTURE", message: "Fixture failed" } } : {}) } });
      if (url.pathname.endsWith("/auth/refresh")) return reply({ accessToken: "fixture" });
      if (url.pathname.endsWith("/auth/me")) return reply({ id: "b".repeat(24), displayName: "Fixture", email: "fixture@example.com", isGuest: false, permissions: ["demo:record"] });
      if (url.pathname === `${endpoint}/takes`) return reply({ takes: rows.filter(row => row.word === url.searchParams.get("word")) });
      if (url.pathname.includes("/samples/")) return reply({}, 404);
      if (url.pathname.endsWith("/video")) { videos++; return reply({}, 502); }
      if (url.pathname === endpoint && request.method() === "GET") return reply({ words, person: "Fixture", configured: true, counts: counts(), recent: rows });
      if (url.pathname === endpoint && request.method() === "POST") {
        posts++; uploadStarted = true;
        if (holdUpload) await new Promise(resolve => { releaseUpload = resolve; });
        const row = { id: String(posts).padStart(24, "0"), word: request.postDataJSON().word, createdAt: new Date().toISOString(), durationMs: 3000, sizeBytes: 204 };
        rows.unshift(row); return reply({ id: row.id, counts: counts() }, 201);
      }
      if (request.method() === "DELETE") {
        deletes++;
        await new Promise(resolve => setTimeout(resolve, 300));
        if (failDelete) return reply({}, 502);
        rows = rows.filter(row => !url.pathname.endsWith(row.id));
        return reply({ counts: counts() });
      }
      return reply({});
    });
    await page.addInitScript(() => {
      localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
      localStorage.setItem("flutter.user_id", JSON.stringify("b".repeat(24)));
      localStorage.setItem("signvoice:demo-auto-save", "true");
      window.Worker = class {
        postMessage(message) {
          setTimeout(() => this.onmessage?.({ data: message.type === "init" ? { id: message.id, type: "ready", ready: {} } : { id: message.id, type: "result", frame: { timestampMs: message.timestampMs, pose: [], hands: [] } } }), 0);
        }
        terminate() {}
      };
      navigator.mediaDevices.getUserMedia = async () => {
        const canvas = document.createElement("canvas"); canvas.width = 640; canvas.height = 360;
        canvas.getContext("2d").fillRect(0, 0, 640, 360);
        return canvas.captureStream(10);
      };
      window.MediaRecorder = class {
        static isTypeSupported() { return true; }
        state = "inactive";
        mimeType = "video/webm";
        start() { this.state = "recording"; setTimeout(() => this.stop(), 600); }
        stop() {
          if (this.state === "inactive") return;
          this.state = "inactive";
          this.ondataavailable?.({ data: new Blob([new Uint8Array([26, 69, 223, 163, 0])], { type: this.mimeType }) });
          this.onstop?.();
        }
      };
    });
    await page.goto(`${process.env.QUAY_DEMO_ORIGIN || "http://127.0.0.1:3002"}/app/quay-demo`);
    const panel = page.getByRole("region", { name: "Các lần quay của từ này", exact: true });
    const counter = async expected => {
      await page.waitForFunction(expected => document.querySelector(".demo-word small")?.textContent === expected && document.querySelector('.demo-chip[aria-pressed="true"] span')?.textContent === expected, expected);
    };
    await counter("1/10");
    const box = await panel.boundingBox();
    assert.ok(box && box.y + box.height < 768, `current-word panel is visible without scrolling: ${JSON.stringify(box)}`);
    await panel.getByRole("button", { name: "Xem", exact: true }).click();
    await page.getByText("Chưa xem được bản trên Drive", { exact: true }).waitFor();
    assert.equal(videos, 1);
    failDelete = true;
    await panel.getByRole("button", { name: "Xóa", exact: true }).click();
    await panel.getByRole("button", { name: "Xóa thật?", exact: true }).click();
    await counter("0/10");
    await counter("1/10");
    assert.equal(await panel.locator("li").count(), 1, "failed delete retains the take");
    failDelete = false;
    await panel.getByRole("button", { name: "Xóa", exact: true }).click();
    await panel.getByRole("button", { name: "Xóa thật?", exact: true }).click();
    await counter("0/10");
    await panel.getByText("Chưa có lần quay.", { exact: true }).waitFor();
    assert.equal(rows.length, 0);
    console.log("PASS saved delete: optimistic title/chip 1 -> 0, failure rollback, old Drive fallback");

    await page.getByRole("button", { name: "Mở camera", exact: true }).click();
    await page.getByText("Camera sẵn sàng. Nhấn Space hoặc bấm Quay.", { exact: true }).waitFor();
    await page.getByRole("button", { name: `${other} 0/10`, exact: true }).click();
    holdUpload = true;
    await page.getByRole("button", { name: "Quay (Space)", exact: true }).click();
    await page.waitForFunction(() => document.querySelector(".demo-takes")?.textContent.includes("đang lưu…"));
    while (!uploadStarted) await page.waitForTimeout(20);
    await page.getByRole("button", { name: `${word} 0/10`, exact: true }).click();
    await page.getByRole("button", { name: "Quay (Space)", exact: true }).click();
    await counter("1/10");
    const before = { posts, deletes };
    await page.getByRole("button", { name: "Xóa lần vừa quay", exact: true }).click();
    await page.getByRole("button", { name: "Xóa thật?", exact: true }).last().click();
    await counter("0/10");
    assert.deepEqual({ posts, deletes }, before, "queued delete makes no network call");
    console.log("PASS queued delete: title/chip 1 -> 0 with no POST or DELETE");
    await page.getByRole("button", { name: `${other} 1/10`, exact: true }).click();
    await panel.getByRole("button", { name: "Xóa", exact: true }).click();
    await panel.getByRole("button", { name: "Xóa thật?", exact: true }).click();
    await counter("0/10");
    await panel.getByText("xóa sau khi lưu xong", { exact: false }).waitFor();
    await page.evaluate(() => {
      window.counterBounces = [];
      new MutationObserver(() => {
        const count = document.querySelector(".demo-word small")?.textContent;
        if (count !== "0/10") window.counterBounces.push(count);
      }).observe(document.querySelector(".demo-word"), { childList: true, characterData: true, subtree: true });
    });
    holdUpload = false; releaseUpload();
    await panel.getByText("Chưa có lần quay.", { exact: true }).waitFor();
    await counter("0/10");
    assert.equal(rows.length, 0);
    assert.equal(deletes, before.deletes + 1);
    assert.deepEqual(await page.evaluate(() => window.counterBounces), []);
    console.log("PASS uploading delete: deferred Drive DELETE after save; no counter bounce");
    await page.getByRole("button", { name: "Quay (Space)", exact: true }).click();
    await panel.getByText(/đã lưu/).waitFor();
    await counter("1/10");
    await panel.getByRole("button", { name: "Xem", exact: true }).click();
    await page.getByRole("button", { name: "Đóng xem lại", exact: true }).waitFor();
    assert.equal(videos, 1, "saved session playback uses its local blob");
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press("Delete");
    await page.keyboard.press("Delete");
    await counter("0/10");
    await panel.getByText("Chưa có lần quay.", { exact: true }).waitFor();
    console.log("PASS saved session: local replay and Delete keyboard shortcut");
    await page.getByRole("checkbox", { name: "Tự lưu sau khi quay", exact: true }).uncheck();
    await page.getByRole("button", { name: "Quay (Space)", exact: true }).click();
    await page.getByRole("button", { name: "Lưu lên Google Drive", exact: true }).waitFor();
    await panel.getByRole("button", { name: "Xem", exact: true }).click();
    await page.getByRole("button", { name: "Đóng xem lại", exact: true }).waitFor();
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press("Backspace");
    await panel.getByText("Chưa có lần quay.", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Đóng xem lại", exact: true }).count(), 0);
    console.log("PASS pending review: Backspace still discards the take and closes replay");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
