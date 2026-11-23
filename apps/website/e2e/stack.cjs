// Express (compiled in the disposable copy), a loopback replica set and Next behind the real proxy, for suites that expect a local launcher.
// Started by run-all.cjs, which supplies a sanitized environment. Sends its origin over IPC and stops when the parent disconnects.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const { createServer } = require("node:http");
const { createRequire } = require("node:module");
const os = require("node:os");
const path = require("node:path");

const root = path.resolve(__dirname, "../../..");
const backend = createRequire(path.join(root, "backend/package.json"));

async function freePort() {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  server.close();
  return port;
}

async function run() {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "signvoice-e2e-stack-"));
  const port = await freePort();
  const nextPort = await freePort();
  const site = `http://127.0.0.1:${port}`;
  const base = { ...process.env };
  const flutter = process.env.W3_FLUTTER_WEB;
  const web = path.join(scratch, "web");
  if (flutter && fs.existsSync(path.join(flutter, "main.dart.js"))) fs.cpSync(flutter, web, { recursive: true });
  else {
    fs.mkdirSync(web);
    fs.writeFileSync(path.join(web, "index.html"), "<!doctype html><html><body></body></html>");
  }
  fs.writeFileSync(path.join(scratch, "empty.env"), "");
  Object.assign(process.env, {
    NODE_ENV: "test", PORT: String(port), SERVE_WEB: "true", WEB_BUILD_DIR: web, SIGNVOICE_ENV_FILE: path.join(scratch, "empty.env"),
    NEXT_PROXY_ENABLED: "true", NEXT_PROXY_ORIGIN: `http://127.0.0.1:${nextPort}`, PUBLIC_ORIGIN: site, CORS_ALLOWED_ORIGINS: site,
    OAUTH_FRONTEND_ORIGIN: site, PASSWORD_RESET_ORIGIN: site, AI_PUBLIC_PROXY: "false", SWAGGER_ENABLED: "false",
    ANDROID_APP_LINK_SHA256: Array(32).fill("AA").join(":"), MONGOMS_RUNTIME_DOWNLOAD: "false",
    JWT_ACCESS_SECRET: "e2e-stack-fixture-access-secret-32-chars", JWT_REFRESH_SECRET: "e2e-stack-fixture-refresh-secret-32-chars",
    // Nothing listens here: password-reset mail is accepted by the API and then fails to send.
    SMTP_HOST: "127.0.0.1", SMTP_PORT: "587", SMTP_SECURE: "false", SMTP_USER: "fixture", SMTP_PASS: "fixture", SMTP_FROM: "no-reply@example.invalid",
    SESSION_CHAIN_MODE: "compat", SESSION_CHAIN_CONTROL_DB: "signvoice_test_control", SESSION_CHAIN_CONTROL_COLLECTION: "transitions",
  });
  const { MongoMemoryReplSet } = backend("mongodb-memory-server-core");
  const mongoose = backend("mongoose");
  const mongo = await MongoMemoryReplSet.create({
    replSet: { count: 1, name: "rs0", ip: "127.0.0.1" },
    binary: { version: "7.0.24", systemBinary: process.env.MONGOMS_SYSTEM_BINARY },
  });
  let server, next;
  async function stop(code) {
    next?.kill();
    server?.closeAllConnections();
    server?.close();
    await mongoose.disconnect().catch(() => {});
    await mongo.stop().catch(() => {});
    fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    process.exit(code);
  }
  process.once("disconnect", () => { void stop(0); });
  try {
    const uri = mongo.getUri("signvoice_e2e_stack");
    assert.ok(/^mongodb:\/\/127\.0\.0\.1:/.test(uri), "Only a loopback disposable database is allowed");
    await mongoose.connect(uri);
    const { Category } = backend("./dist/models/Category.model.js");
    const { DictionaryEntry } = backend("./dist/models/DictionaryEntry.model.js");
    const communication = "1123456789abcdef01234567";
    const school = "1123456789abcdef01234568";
    await Category.insertMany([
      { _id: communication, name: "Giao tiếp", slug: "giao-tiep" }, { _id: school, name: "Trường học", slug: "truong-hoc" },
    ]);
    const defaults = { createdBy: "2123456789abcdef01234567", difficulty: "BEGINNER", videoUrl: "https://fixture.invalid/none.mp4", status: "PUBLISHED" };
    await DictionaryEntry.insertMany([
      { ...defaults, _id: "0123456789abcdef01234567", categoryId: communication, word: "Xin chào", definition: "Lời chào khi gặp mặt.",
        usageExample: "Xin chào bạn.", notes: "Giữ lòng bàn tay hướng ra ngoài.", publishedAt: new Date(), viewCount: 100 },
      ...Array.from({ length: 34 }, (_, index) => ({ ...defaults, categoryId: index % 2 ? communication : school,
        word: `Bài học ${String(index + 1).padStart(2, "0")}`, definition: "Nội dung và ví dụ minh họa dùng trong một bài học.",
        publishedAt: new Date(2020, 0, 1 + index), viewCount: index })),
    ]);
    await DictionaryEntry.init();
    const { createApp } = backend("./dist/app.js");
    // One browser run opens more than 60 documents a minute, so requests rotate over apps with separate proxy limiters (backend
    // tests cover the limiter). All are built before listening: createApp compresses the Flutter bundle synchronously, and that
    // pause would make the proxy reuse sockets that Next has already closed.
    const apps = [];
    while (apps.length < 4) apps.push(await createApp());
    server = createServer({ keepAliveTimeout: 30_000 }, (request, response) =>
      apps[Math.floor(Date.now() / 10_000) % apps.length](request, response)).listen(port, "127.0.0.1");
    await once(server, "listening");
    next = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", String(nextPort)], {
      cwd: path.join(root, "apps/website"), stdio: "inherit", windowsHide: true,
      env: { ...base, NODE_ENV: "production", API_INTERNAL_ORIGIN: site, WEBSITE_CANONICAL_ORIGIN: site, WEBSITE_INDEXABLE: "true" },
    });
    for (let attempt = 0; attempt < 80; attempt++) {
      if (await fetch(`http://127.0.0.1:${nextPort}/health`).then((response) => response.ok, () => false)) {
        process.send(site);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error("Next did not become ready");
  } catch (error) {
    console.error(error);
    await stop(1);
  }
}

void run();
