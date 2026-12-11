import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as kit from "./camera-qualification.mjs";

const fixture = (name) => JSON.parse(readFileSync(new URL(`../lib/sign-practice/__fixtures__/${name}.json`, import.meta.url)));
function dataset(t) {
 const dir = mkdtempSync(join(tmpdir(), "camera-qualification-"));
 t.after(() => rmSync(dir, { recursive: true, force: true }));
 const templates = ["chao", "ban-khoe-khong"].map((name, i) => {
  writeFileSync(join(dir, `template-${i}.json`), JSON.stringify(fixture(name)));
  writeFileSync(join(dir, `clip-${i}.json`), JSON.stringify(fixture(`owner-${name}-landmarks`)));
  return { id: `t${i}`, signId: `s${i}`, signerId: null, file: `template-${i}.json`, motion: "dynamic", dominantHand: "right", hands: i + 1 };
 });
 const recordings = templates.map((tpl, i) => ({ id: `r${i}`, signId: tpl.signId, signerId: "p001", file: `clip-${i}.json`, motion: "dynamic", dominantHand: i ? "right" : "left", hands: i + 1, lighting: "normal", distance: "seated", shoulders: "partial", source: "owner", consent: "granted" }));
 const manifest = { version: 1, templates, recordings };
 return { dir, manifest, save() { writeFileSync(join(dir, "qualification.json"), JSON.stringify(manifest)); } };
}

test("owner clips pass without claiming learner recall or independent signers", async (t) => {
 const data = dataset(t); data.save();
 const report = await kit.qualifyDirectory(data.dir);
 assert.equal(report.status, "BLOCKED_DATA");
 assert.equal(report.genuine.total, 2);
 assert.equal(report.genuine.accepted, 2);
 assert.equal(report.by.source.owner.total, 2);
 assert.equal(report.by.signerId.p001.total, 2);
 assert.equal(report.by.hands[1].total, 1);
 assert.equal(report.by.hands[2].total, 1);
 assert.equal(report.coverage.learnerSigners, 0);
 assert.ok(report.genuine.wilson95[0] < 0.35);
 assert.equal(report.impostor.total, 2);
 assert.equal(report.thresholds[0].n, 0);
 assert.equal(JSON.stringify(report).includes(data.dir), false);
});

test("same-signer references are excluded, including owner and synthetic repetitions", async (t) => {
 const data = dataset(t);
 data.manifest.templates[0].signerId = "p001";
 data.manifest.recordings[1].source = "synthetic";
 data.save();
 const report = await kit.qualifyDirectory(data.dir);
 assert.equal(report.genuine.total, 1);
 assert.equal(report.excluded.length, 1);
 assert.equal(report.excluded[0].reason, "NO_HELD_OUT_REFERENCE");
 assert.equal(report.coverage.learnerSigners, 0);
});

test("rejects unconsented data, unknown metadata, escaping paths and inconsistent labels", async (t) => {
 for (const mutate of [
  (m) => { m.recordings[0].consent = "pending"; },
  (m) => { m.recordings[0].email = "private@example.invalid"; },
  (m) => { m.recordings[0].file = "../private.json"; },
  (m) => { m.recordings[0].motion = "static"; },
  (m) => { m.recordings.push(m.recordings[0]); },
 ]) {
  const data = dataset(t); mutate(data.manifest); data.save();
  await assert.rejects(kit.qualifyDirectory(data.dir), /INVALID_/);
 }
});

test("reads exporter queries and preserves missing coordinates; rejects corrupt feature lengths", async (t) => {
 const data = dataset(t);
 const { adaptD1Template, decodeTemplate } = await import("../lib/sign-practice/matcher.ts");
 const query = decodeTemplate(await adaptD1Template(fixture("chao"), { dominantHand: "right", motion: "dynamic", policyAllowed: true, reviewed: false }));
 writeFileSync(join(data.dir, "query.json"), JSON.stringify({ queries: { standing: query } }, (_k, v) => ArrayBuffer.isView(v) ? Array.from(v) : v));
 data.manifest.recordings[0].file = "query.json";
 data.manifest.recordings[0].query = "standing";
 data.save();
 assert.equal((await kit.qualifyDirectory(data.dir)).genuine.total, 2);
 writeFileSync(join(data.dir, "query.json"), JSON.stringify({ queries: { standing: { ...query, features: [0], mask: [1] } } }));
 await assert.rejects(kit.qualifyDirectory(data.dir), /INVALID_/);
});

test("synthetic frozen input fails and cannot count as a real learner", async (t) => {
 const data = dataset(t);
 const raw = fixture("owner-chao-landmarks");
 const still = raw.frames[12];
 raw.frames = raw.frames.map((frame) => ({ ...still, timestampMs: frame.timestampMs }));
 writeFileSync(join(data.dir, "clip-0.json"), JSON.stringify(raw));
 data.manifest.recordings[0].source = "synthetic";
 data.save();
 const report = await kit.qualifyDirectory(data.dir);
 assert.equal(report.rows[0].passed, false);
 assert.equal(report.by.source.synthetic.accepted, 0);
 assert.equal(report.learnerGenuine.total, 0);
});

test("guidance uses live shoulder visibility .5, separately from extractor visibility .4", async (t) => {
 const data = dataset(t);
 const raw = fixture("owner-chao-landmarks");
 for (const frame of raw.frames) for (const i of [11, 12]) frame.pose[i][3] = .49;
 writeFileSync(join(data.dir, "clip-0.json"), JSON.stringify(raw));
 data.manifest.recordings[0].source = "learner";
 data.save();
 const report = await kit.qualifyDirectory(data.dir);
 assert.equal(report.rows[0].chips.shoulder, true);
 assert.equal(report.thresholds[2].n, 1);
 assert.equal(report.thresholds[2].flagged, 1);
});

test("joins only aggregate lookalike counts with provenance, without importing identifying rows", async (t) => {
 const data = dataset(t); data.save();
 const file = join(data.dir, "lookalike.json");
 writeFileSync(file, JSON.stringify({ threshold: .5, matrix: { metrics: { impostor: { accepted: 3, total: 10 } }, rows: [{ private: "never-copy-this" }] } }));
 const report = await kit.qualifyDirectory(data.dir, { lookalike: file });
 assert.equal(report.importedLookalike.rate, .3);
 assert.equal(report.importedLookalike.reportSha256.length, 64);
 assert.equal(JSON.stringify(report).includes("never-copy-this"), false);
 writeFileSync(file, JSON.stringify({ threshold: .5, matrix: { metrics: { impostor: { accepted: 11, total: 10 } } } }));
 await assert.rejects(kit.qualifyDirectory(data.dir, { lookalike: file }), /INVALID_LOOKALIKE/);
});
