const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

function lintCounts(report) {
  const counts = {};
  for (const diagnostic of report.diagnostics) {
    const key = JSON.stringify([diagnostic.location.path.replaceAll("\\", "/"), diagnostic.category, diagnostic.severity, diagnostic.message]);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
}

function checkLint(report, baseline) {
  const failures = [];
  if (report.summary.errors) failures.push(`${report.summary.errors} lint errors`);
  if (report.summary.diagnosticsNotPrinted) failures.push("Incomplete lint report");
  for (const [key, count] of Object.entries(lintCounts(report))) {
    if (count > (baseline.diagnostics[key] ?? 0)) failures.push(`New diagnostic (${count}): ${key}`);
  }
  return failures;
}

module.exports = { lintCounts, checkLint };
if (require.main === module) {
  const result = spawnSync(process.execPath, [require.resolve("@biomejs/biome/bin/biome"), "lint", "app", "components", "lib", "scripts", "next.config.mjs", "--reporter=json", "--max-diagnostics=none"], {
    cwd: path.resolve(__dirname, ".."), encoding: "utf8", maxBuffer: 10 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || `Biome failed: ${result.status}`);
  const report = JSON.parse(result.stdout);
  const baseline = JSON.parse(fs.readFileSync(path.join(__dirname, "lint-baseline.json"), "utf8"));
  const failures = checkLint(report, baseline);
  for (const failure of failures) console.error(`FAIL ${failure}`);
  console.log(`${report.summary.warnings} warnings, ${report.summary.infos} infos, ${report.summary.errors} errors; ${failures.length} baseline failures.`);
  if (failures.length) process.exitCode = 1;
}
