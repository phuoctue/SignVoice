// X11 build proxies: uncompressed bytes and sum of individually gzipped chunks, not browser transfer.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { gzipSync } = require("node:zlib");

function posixPath(value) {
  return value.replaceAll("\\", "/");
}

function routeKey(value) {
  return path.posix.normalize(`/${posixPath(value)}`);
}

function chunkPath(value) {
  return path.posix.normalize(posixPath(value).replace(/^\/?_next\//, "").replace(/^\/+/, ""));
}

function measureBuild(root) {
  const build = JSON.parse(fs.readFileSync(path.join(root, "build-manifest.json"), "utf8"));
  const rows = [];
  function sizes(chunks) {
    const files = [...new Set(chunks.map(chunkPath))];
    let raw = 0;
    let gzip = 0;
    for (const file of files) {
      const bytes = fs.readFileSync(path.join(root, file));
      raw += bytes.length;
      gzip += gzipSync(bytes).length;
    }
    return { files: files.length, raw, gzip };
  }
  for (const name of fs.readdirSync(path.join(root, "server/app"), { recursive: true })) {
    if (!name.endsWith("page_client-reference-manifest.js")) continue;
    const context = {};
    // Execute only local Next build output, never downloaded manifests.
    vm.runInNewContext(fs.readFileSync(path.join(root, "server/app", name), "utf8"), context);
    for (const [route, manifest] of Object.entries(context.__RSC_MANIFEST)) {
      rows.push({ route: routeKey(route), entryJS: sizes(Object.values(manifest.entryJSFiles).flat()),
        syncJS: sizes([...build.rootMainFiles, ...Object.values(manifest.clientModules).filter(module => !module.async).flatMap(module => module.chunks)]) });
    }
  }
  if (!rows.length) throw new Error("No route manifests found; run a production build first.");
  return rows.sort((a, b) => a.route.localeCompare(b.route));
}

function checkBudget(rows, budget) {
  const failures = [];
  const warnings = [];
  const { ratio = 0, bytes = 0 } = budget.tolerance ?? {};
  if (!Number.isFinite(ratio) || ratio < 0 || !Number.isSafeInteger(bytes) || bytes < 0) {
    throw new Error("Invalid JS budget tolerance");
  }
  for (const route of Object.keys(budget.routes)) {
    if (!rows.some(row => row.route === route)) failures.push(`Missing route: ${route}`);
  }
  for (const row of rows) {
    const limits = budget.routes[row.route];
    if (!limits) { failures.push(`Unbudgeted route: ${row.route}`); continue; }
    for (const metric of ["entryJS", "syncJS"]) {
      const baseline = limits[metric];
      const limit = baseline + Math.max(bytes, Math.ceil(baseline * ratio));
      if (!Number.isSafeInteger(baseline) || baseline <= 0 || row[metric].gzip > limit) {
        failures.push(`${row.route} ${metric}: ${row[metric].gzip} gzip bytes exceeds ${limit} (baseline ${baseline})`);
      } else if (row[metric].gzip > baseline) {
        warnings.push(`${row.route} ${metric}: ${row[metric].gzip}/${limit} gzip bytes (above baseline ${baseline}, within tolerance)`);
      }
    }
  }
  return { failures, warnings };
}

module.exports = { measureBuild, checkBudget };
if (require.main === module) {
  const check = process.argv.includes("--check");
  const root = path.resolve(__dirname, "../.next");
  const rows = measureBuild(root);
  if (!check) console.log(JSON.stringify(rows, null, 2));
  else {
    const budget = JSON.parse(fs.readFileSync(path.join(__dirname, "js-budget.json"), "utf8"));
    const { failures, warnings } = checkBudget(rows, budget);
    for (const warning of warnings) console.warn(`WARN ${warning}`);
    for (const failure of failures) console.error(`FAIL ${failure}`);
    console.log(`${rows.length} routes checked; ${failures.length} budget failures.`);
    if (failures.length) process.exitCode = 1;
  }
}
