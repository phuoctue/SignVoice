import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { test } from "node:test";
const require = createRequire(import.meta.url);

test("bundle measurement deduplicates chunks, excludes async modules, and fails closed on missing routes/files", () => {
  const { measureBuild, checkBudget } = require("./X11-measure-build.cjs");
  const root = mkdtempSync(path.join(tmpdir(), "js-budget-"));
  try {
    mkdirSync(path.join(root, "server/app"), { recursive: true });
    mkdirSync(path.join(root, "static"));
    writeFileSync(path.join(root, "static/a.js"), "hello");
    writeFileSync(path.join(root, "static/b.js"), "world");
    writeFileSync(path.join(root, "build-manifest.json"), JSON.stringify({ rootMainFiles: ["static/a.js"] }));
    const manifest = { "/demo/page": { entryJSFiles: { page: ["static/a.js", "static/a.js"] }, clientModules: { sync: { chunks: ["static/b.js"], async: false }, lazy: { chunks: ["static/missing.js"], async: true } } } };
    writeFileSync(path.join(root, "server/app/page_client-reference-manifest.js"), `globalThis.__RSC_MANIFEST = ${JSON.stringify(manifest)}`);
    const rows = measureBuild(root);
    assert.deepEqual(rows, [{ route: "/demo/page", entryJS: { files: 1, raw: 5, gzip: 25 }, syncJS: { files: 2, raw: 10, gzip: 50 } }]);
    const budget = { routes: { "/demo/page": { entryJS: 25, syncJS: 50 } } };
    assert.deepEqual(checkBudget(rows, budget).failures, []);
    assert.equal(checkBudget([{ ...rows[0], entryJS: { gzip: 26 } }], budget).failures.length, 1);
    assert.equal(checkBudget([], budget).failures.length, 1);
    assert.equal(checkBudget([...rows, { ...rows[0], route: "/new/page" }], budget).failures.length, 1);
    rmSync(path.join(root, "static/a.js"));
    assert.throws(() => measureBuild(root), /ENOENT/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("lint baseline rejects new warnings even if total falls and always rejects errors", () => {
  const { lintCounts, checkLint } = require("./check-lint-baseline.cjs");
  const diagnostic = { severity: "warning", category: "lint/test", message: "problem", location: { path: "app\\a.ts" } };
  const report = { summary: { errors: 0, diagnosticsNotPrinted: 0 }, diagnostics: [diagnostic, diagnostic] };
  const baseline = { diagnostics: lintCounts(report) };
  assert.deepEqual(checkLint(report, baseline), []);
  assert.deepEqual(checkLint({ ...report, diagnostics: [diagnostic] }, baseline), []);
  assert.equal(checkLint({ ...report, diagnostics: [{ ...diagnostic, location: { path: "app/b.ts" } }] }, baseline).length, 1);
  assert.equal(checkLint({ ...report, summary: { errors: 1, diagnosticsNotPrinted: 0 }, diagnostics: [] }, baseline).length, 1);
  assert.equal(checkLint({ ...report, summary: { errors: 0, diagnosticsNotPrinted: 1 } }, baseline).length, 1);
});
