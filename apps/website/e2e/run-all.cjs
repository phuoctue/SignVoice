// Builds a disposable copy of the workspace and runs every browser suite in it. Nothing touches the shared .next, backend/dist,
// .runtime media, .env files or any database: suites only use intercepted APIs or a loopback mongodb-memory-server.
const { spawn, spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const { createServer } = require("node:http");
const os = require("node:os");
const path = require("node:path");

const root = path.resolve(__dirname, "../../..");
const home = os.homedir();
const firstExisting = (...files) => files.find((file) => file && fs.existsSync(file));

const npx = path.join(home, "AppData/Local/npm-cache/_npx");
const playwright = firstExisting(process.env.W3_PLAYWRIGHT, path.join(root, "node_modules/playwright"),
  ...(fs.existsSync(npx) ? fs.readdirSync(npx).map((entry) => path.join(npx, entry, "node_modules/playwright")) : []));
const chrome = firstExisting(process.env.W3_CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome");
const mongo = firstExisting(process.env.MONGOMS_SYSTEM_BINARY, path.join(home, ".cache/mongodb-binaries/mongod-x64-win32-7.0.24.exe"));

// "next" suites drive one shared Next listener, "stack" suites get stack.cjs, "own" suites start their own Express, Mongo and Next.
const suites = {
  presentation: { kind: "next" },
  "teacher-role": { kind: "next" },
  "learning-assistant": { kind: "next" },
  "lazy-ui": { kind: "next" },
  "topic-study": { kind: "next" },
  "camera-practice": { kind: "next" },
  "topic-word-list": { kind: "next" },
  "review-quiz": { kind: "next" },
  "home-review-card": { kind: "next" },
  "v76-regressions": { kind: "next" },
  "v61-regressions": { kind: "next" },
  "dictionary-metadata": { kind: "next" },
  "next-port-3": { kind: "next" },
  "next-port-8": { kind: "next" },
  "port7-quan-tri-stage2": { kind: "next", origin: "PORT7_ORIGIN" },
  "port9-lich-hoc-thong-tin": { kind: "next", origin: "PORT9_ORIGIN" },
  "next-port-10-collections-staff": { kind: "next", origin: "PORT10_ORIGIN" },
  "cam-web-1": { kind: "next", origin: "CAM_WEB_NEXT_ORIGIN" },
  "port4-hoi-thoai-giao-tiep": { kind: "own" },
  "port5-quan-tri": { kind: "own" },
  // Includes learning-hub.cjs.
  library: { kind: "own", env: { LIB_SKIP_APP_SHELL: "1" } },
  "learning-hub": { kind: "own", file: "library", env: { LIB_SKIP_APP_SHELL: "1", LIB_LEARNING_HUB_ONLY: "1" } },
  "app-shell": { kind: "stack", env: { WEB_AUTH_DISPOSABLE_DATABASE: "1" } },
  auth: { kind: "stack", env: { WEB_AUTH_DISPOSABLE_DATABASE: "1" } },
  "next-port-16-shared": { kind: "stack", env: { WEB_AUTH_DISPOSABLE_DATABASE: "1" } },
  "auth-ui": { kind: "own" },
  // Public site and ingress.
  e2e: { kind: "own", ports: ["W3_API_PORT", "W3_NEXT_PORT"] },
  // Header, motion, Flutter links and browser-history.cjs against a launcher-like stack.
  "e2e-local": { kind: "stack", file: "e2e", env: { W3_LOCAL_SKIP_AI: "1" } },
};

const args = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const reuse = option("workspace");
const keep = args.includes("--keep") || Boolean(reuse);
const selected = args.filter((arg) => !arg.startsWith("--"));
for (const name of selected) if (!suites[name]) throw new Error(`Unknown suite ${name}. Choose from: ${Object.keys(suites).join(", ")}`);
if (!playwright || !chrome) throw new Error("Set W3_PLAYWRIGHT to an installed playwright module and W3_CHROME to a Chrome binary");

// Only operating-system variables are inherited, so no service credential can reach a suite.
const allow = /^(SYSTEMROOT|WINDIR|COMSPEC|PATH|PATHEXT|TEMP|TMP|USERPROFILE|HOME|LOCALAPPDATA|APPDATA|PROGRAMDATA|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE)$/i;
const safeEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => allow.test(key)));

const work = reuse ? path.resolve(reuse) : fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), "signvoice-e2e-"));
const website = path.join(work, "apps/website");
const logs = path.join(work, "logs");
const links = [];
const children = new Set();

function mirror(relative, skip = []) {
  const from = path.join(root, relative);
  const to = path.join(work, relative);
  fs.mkdirSync(to, { recursive: true });
  if (process.platform === "win32") {
    const result = spawnSync("robocopy", [from, to, "/MIR", "/XJ", "/MT:16", "/NFL", "/NDL", "/NJH", "/NJS", "/NP",
      "/XF", ".env*", "/XD", ...skip.map((entry) => path.join(from, entry)), ...skip.map((entry) => path.join(to, entry))], { stdio: "ignore" });
    if (result.status === null || result.status >= 8) throw new Error(`Could not copy ${relative}`);
  } else {
    const result = spawnSync("rsync", ["-a", "--delete", "--exclude=.env*", ...skip.map((entry) => `--exclude=/${entry}`), `${from}/`, `${to}/`]);
    if (result.status !== 0) throw new Error(`Could not copy ${relative}`);
  }
}

function link(target, name) {
  const file = path.join(work, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file)) fs.symlinkSync(target, file, "junction");
  links.push(file);
}

function build(label, command, cwd) {
  const started = Date.now();
  const result = spawnSync(process.execPath, command, { cwd, env: { ...safeEnv, NEXT_TELEMETRY_DISABLED: "1" }, encoding: "utf8" });
  fs.writeFileSync(path.join(logs, `${label}.log`), `${result.stdout}\n${result.stderr}`);
  if (result.status !== 0) throw new Error(`${label} failed:\n${`${result.stdout}\n${result.stderr}`.slice(-4000)}`);
  console.log(`${label}: ${Math.round((Date.now() - started) / 1000)}s`);
}

/** Identifies the tested product source, so a result can be matched to a diff. */
function fingerprint() {
  const hash = createHash("sha256");
  const visit = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "en"))) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) { if (![".next", "node_modules", "e2e", "dist"].includes(entry.name)) visit(file); }
      // Line endings differ between checkouts of one commit.
      else if (entry.isFile()) {
        const text = fs.readFileSync(file, "latin1").split(String.fromCharCode(13)).join("");
        hash.update(path.relative(work, file).split(path.sep).join("/")).update(text, "latin1");
      }
    }
  };
  for (const directory of ["apps/website", "backend/src", "packages"]) visit(path.join(work, directory));
  return hash.digest("hex").slice(0, 16);
}

function prepare() {
  fs.mkdirSync(logs, { recursive: true });
  // Turbopack rejects a node_modules link that leaves the workspace, so it is copied; the backend only needs a link.
  if (!fs.existsSync(path.join(work, "node_modules/next"))) mirror("node_modules", ["@signvoice"]);
  mirror("apps/website", [".next", "node_modules"]);
  mirror("packages", ["api-client/node_modules"]);
  mirror("backend/src");
  mirror("backend/public");
  mirror("android/app/hand-model/assets");
  for (const file of ["package.json", "package-lock.json", "backend/package.json", "backend/tsconfig.json"]) {
    fs.copyFileSync(path.join(root, file), path.join(work, file));
  }
  const head = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).stdout?.trim();
  console.log(`Source ${fingerprint()} on ${head}, ${new Date().toISOString()}`);
  link(path.join(work, "packages/api-client"), "node_modules/@signvoice/api-client");
  link(path.join(root, "backend/node_modules"), "backend/node_modules");
  // Mirroring packages removes their emitted files even when the product build is reused.
  build("api-client", [path.join(work, "node_modules/typescript/bin/tsc"), "-p", "packages/api-client/tsconfig.json"], work);
  if (args.includes("--skip-build")) return;
  // Only the emitted JavaScript matters here; type errors belong to the typecheck step.
  build("backend", [path.join(root, "backend/node_modules/typescript/bin/tsc")], path.join(work, "backend"));
  fs.rmSync(path.join(website, ".next"), { recursive: true, force: true });
  build("website", [path.join(work, "node_modules/next/dist/bin/next"), "build"], website);
}

async function waitFor(url) {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      await response.arrayBuffer();
      if (response.ok) return;
    } catch { /* starting */ }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Listener did not become ready: ${url}`);
}

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function start(command, options) {
  const child = spawn(process.execPath, command, { windowsHide: true, ...options });
  children.add(child);
  child.once("exit", () => children.delete(child));
  return child;
}

/** Public dictionary answers for server rendering; browser requests to the API are intercepted by each suite. */
async function startNext() {
  const entry = {
    _id: "51a110ca1d1c70000000000a", word: "Xin chào", definition: "Lời chào khi gặp mặt.", usageExample: "Xin chào bạn.", notes: "",
    difficulty: "BEGINNER", videoUrl: "https://fixture.invalid/none.mp4", imageUrls: [], aliases: [], status: "PUBLISHED", viewCount: 1,
    categoryId: { _id: "51a110ca1d1c700000000001", name: "Giao tiếp", slug: "giao-tiep" },
    publishedAt: "2026-01-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const api = createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://fixture.invalid");
    const data = pathname === `/api/v1/dictionary/${entry._id}` ? entry
      : pathname === "/api/v1/dictionary/popular" ? [entry]
        : pathname === "/api/v1/dictionary" ? { entries: [entry], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } }
          : pathname === "/api/v1/categories" ? [entry.categoryId] : undefined;
    response.writeHead(data ? 200 : 404, { "Content-Type": "application/json" });
    response.end(JSON.stringify(data ? { success: true, data } : { success: false, error: { code: "NOT_FOUND" } }));
  });
  await new Promise((resolve) => api.listen(0, "127.0.0.1", resolve));
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const child = start([path.join(work, "node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: website, stdio: ["ignore", fs.openSync(path.join(logs, "next.log"), "w"), "inherit"],
    env: { ...safeEnv, NODE_ENV: "production", API_INTERNAL_ORIGIN: `http://127.0.0.1:${api.address().port}`, WEBSITE_CANONICAL_ORIGIN: origin, WEBSITE_INDEXABLE: "false" },
  });
  try { await waitFor(`${origin}/health`); }
  catch (error) {
    child.kill();
    api.closeAllConnections();
    api.close();
    throw error;
  }
  return { origin, close: () => { child.kill(); api.close(); } };
}

async function startStack(name) {
  const child = start([path.join(website, "e2e/stack.cjs")], {
    cwd: website, stdio: ["ignore", fs.openSync(path.join(logs, `${name}-stack.log`), "w"), fs.openSync(path.join(logs, `${name}-stack-error.log`), "w"), "ipc"],
    env: { ...safeEnv, ...(mongo && { MONGOMS_SYSTEM_BINARY: mongo }) },
  });
  const origin = await new Promise((resolve, reject) => {
    child.once("message", resolve);
    child.once("exit", (code) => reject(new Error(`The ${name} stack stopped with ${code}`)));
  });
  return { origin, close: () => new Promise((resolve) => { child.once("exit", resolve); child.disconnect(); }) };
}

async function runSuite(name, shared) {
  const { kind, file: source = name, origin: originKey = "W3_LOCAL_ORIGIN", env = {}, ports = [] } = suites[name];
  const stack = kind === "stack" ? await startStack(name) : undefined;
  const origin = stack?.origin ?? shared;
  const file = path.join(logs, `${name}.log`);
  const log = fs.openSync(file, "w");
  const images = path.join(work, "images");
  fs.mkdirSync(images, { recursive: true });
  const child = start([path.join(website, "e2e", `${source}.cjs`)], {
    cwd: website, stdio: ["ignore", log, log],
    env: {
      ...safeEnv, ...env, W3_PLAYWRIGHT: playwright, W3_CHROME: chrome, ...(mongo && { MONGOMS_SYSTEM_BINARY: mongo }),
      // Every suite with a capture default outside the repository writes into the disposable copy instead.
      PORT4_IMAGE_DIR: images, PORT5_IMAGE_DIR: images, PORT7_IMAGE_DIR: images, PORT9_IMAGE_DIR: images, PORT10_IMAGE_DIR: images, PORT16_IMAGE_DIR: images, V61_SCREENSHOTS: images,
      V7_CAM_SCREENSHOTS: images, V100_SCREENSHOTS: images,
      TEACHROLE_IMAGE_DIR: images,
      ...(kind !== "own" && { [originKey]: origin }),
      ...Object.fromEntries(await Promise.all(ports.map(async (key) => [key, String(await freePort())]))),
    },
  });
  const deadline = setTimeout(() => child.kill(), 20 * 60_000);
  const [code, signal] = await new Promise((resolve) => child.once("exit", (...exit) => resolve(exit)));
  clearTimeout(deadline);
  fs.closeSync(log);
  await stack?.close();
  return { name, passed: code === 0, reason: signal ? `stopped by ${signal}` : `exit ${code}`, log: file };
}

function clean() {
  for (const child of children) child.kill();
  if (keep) {
    console.log(`Kept workspace: ${work}`);
    return;
  }
  // Remove links first so a recursive delete can never follow them.
  for (const file of links) fs.rmSync(file, { force: true, recursive: false });
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}

async function run() {
  prepare();
  const names = selected.length ? selected : Object.keys(suites);
  const next = names.some((name) => suites[name].kind === "next") ? await startNext() : undefined;
  const results = [];
  try {
    for (const name of names) {
      const started = Date.now();
      const result = await runSuite(name, next?.origin);
      result.seconds = Math.round((Date.now() - started) / 1000);
      results.push(result);
      console.log(`${result.passed ? "PASS" : "FAIL"} ${name} (${result.seconds}s${result.passed ? "" : `, ${result.reason}`})`);
      if (!result.passed) console.log(fs.readFileSync(result.log, "utf8").trimEnd().split("\n").slice(-30).map((line) => `    ${line.slice(0, 400)}`).join("\n"));
    }
  } finally {
    next?.close();
  }
  console.log(`\n${results.filter((result) => result.passed).length}/${results.length} suites passed`);
  for (const { name, passed, seconds } of results) console.log(`${passed ? "PASS" : "FAIL"}  ${name.padEnd(34)} ${seconds}s`);
  if (results.some((result) => !result.passed)) process.exitCode = 1;
}

for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => { clean(); process.exit(130); });
run().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => {
  // Windows releases a killed child's files shortly after it exits.
  setTimeout(clean, 1500);
});
