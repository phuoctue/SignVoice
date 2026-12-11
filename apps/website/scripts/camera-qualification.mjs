// Offline only. Never trains, mutates, or imports into the application scorer.
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { resolve, relative, isAbsolute } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { adaptD1Template, matchSign } from "../lib/sign-practice/matcher.ts";
import { extractClip } from "../lib/sign-practice/capture/extractor.ts";
import { liveHints } from "../app/(app)/app/tu-dien/camera-practice/guidance.ts";

const website = fileURLToPath(new URL("../", import.meta.url));
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const check = (ok, code) => { if (!ok) throw new Error(`INVALID_${code}`); };
const id = (value) => typeof value === "string" && /^[a-z][a-z0-9-]{0,31}$/.test(value);
const fields = (row, allowed) => check(row && typeof row === "object" && Object.keys(row).every((key) => allowed.includes(key)), "FIELDS");
function localFile(dir, file) {
 check(typeof file === "string" && !isAbsolute(file), "PATH");
 const root = realpathSync(dir);
 const lexical = relative(root, resolve(root, file));
 check(lexical && !lexical.startsWith("..") && !isAbsolute(lexical), "PATH");
 const target = realpathSync(resolve(root, file));
 const rel = relative(root, target);
 check(rel && !rel.startsWith("..") && !isAbsolute(rel), "PATH");
 return target;
}
function metric(values) {
 const total = values.length, accepted = values.filter(Boolean).length;
 if (!total) return { accepted, total, rate: null, wilson95: null };
 const rate = accepted / total, z2 = 1.96 ** 2, d = 1 + z2 / total;
 const center = (rate + z2 / (2 * total)) / d;
 const half = 1.96 * Math.sqrt(rate * (1 - rate) / total + z2 / (4 * total ** 2)) / d;
 return { accepted, total, rate, wilson95: [Math.max(0, center - half), Math.min(1, center + half)] };
}
function exportedQuery(value) {
 const n = value?.frames * 134;
 check(Number.isInteger(value?.frames) && value.frames >= 2 && value.frames <= 128 && value.dimensions === 134, "QUERY_SHAPE");
 check(Array.isArray(value.features) && value.features.length === n && Array.isArray(value.mask) && value.mask.length === n, "QUERY_SHAPE");
 const mask = value.observedMask ?? value.mask;
 check(Array.isArray(mask) && mask.length === n && mask.every((v) => v === 0 || v === 1), "QUERY_MASK");
 check(value.mask.every((v) => v === 0 || v === 1) && value.features.every((v, i) => Number.isFinite(v) || (v === null && !mask[i])), "QUERY_FEATURES");
 check(Array.isArray(value.timestampsMs) && value.timestampsMs.length === value.frames && value.timestampsMs.every((v, i, a) => Number.isFinite(v) && (!i || v > a[i - 1])), "QUERY_TIMING");
 check(value.capture && ["durationMs", "fps", "poseCoverage", "sourceFrames"].every((key) => Number.isFinite(value.capture[key])) && typeof value.capture.invalid === "boolean", "QUERY_CAPTURE");
 check(Array.isArray(value.capture.maxHandGapMs) && value.capture.maxHandGapMs.length === 2 && value.capture.maxHandGapMs.every(Number.isFinite), "QUERY_CAPTURE");
 check(["left", "right"].includes(value.dominantHand) && Number.isFinite(value.fps) && typeof value.mirrored === "boolean", "QUERY_META");
 return { ...value, features: Float64Array.from(value.features, (v) => v === null ? NaN : v), mask: Uint8Array.from(mask), timestampsMs: Float64Array.from(value.timestampsMs) };
}
function chipObservations(raw) {
 if (!Array.isArray(raw?.frames)) return null;
 const hints = raw.frames.map((frame) => liveHints(frame, null));
 return {
  edge: hints.some((hint) => hint.edge),
  shoulder: hints.some((hint) => !hint.shoulders),
 };
}

export async function qualifyDirectory(directory, { lookalike } = {}) {
 const manifest = read(localFile(directory, "qualification.json"));
 fields(manifest, ["version", "templates", "recordings"]);
 check(manifest.version === 1 && Array.isArray(manifest.templates) && manifest.templates.length && Array.isArray(manifest.recordings) && manifest.recordings.length, "MANIFEST");
 for (const list of [manifest.templates, manifest.recordings]) {
  check(new Set(list.map((row) => row.id)).size === list.length, "DUPLICATE_ID");
  for (const row of list) {
   check(id(row.id) && id(row.signId) && (row.signerId === null || /^p[0-9]{3,6}$/.test(row.signerId)), "ID");
   check(["static", "dynamic"].includes(row.motion) && ["left", "right"].includes(row.dominantHand) && [1, 2].includes(row.hands), "LABEL");
  }
 }
 const templates = [];
 for (const row of manifest.templates) {
  fields(row, ["id", "signId", "signerId", "file", "motion", "dominantHand", "hands"]);
  const template = await adaptD1Template(read(localFile(directory, row.file)), { dominantHand: row.dominantHand, motion: row.motion, reviewed: false, policyAllowed: true });
  check(template.quality.usable, "UNUSABLE_TEMPLATE");
  templates.push({ ...row, template });
 }
 const rows = [], excluded = [], impostors = [];
 for (const row of manifest.recordings) {
  fields(row, ["id", "signId", "signerId", "file", "query", "motion", "dominantHand", "hands", "lighting", "distance", "shoulders", "source", "consent"]);
  check(row.signerId !== null && row.consent === "granted", "CONSENT");
  check(["learner", "owner", "synthetic"].includes(row.source) && ["normal", "dim", "backlit"].includes(row.lighting) && ["near", "seated", "far"].includes(row.distance) && ["full", "partial", "missing"].includes(row.shoulders), "METADATA");
  const references = templates.filter((tpl) => tpl.signId === row.signId);
  check(references.length && references.every((tpl) => tpl.motion === row.motion && tpl.hands === row.hands), "LABEL_MISMATCH");
  const heldOut = references.filter((tpl) => tpl.signerId !== row.signerId);
  const raw = read(localFile(directory, row.file));
  if (!heldOut.length) { excluded.push({ id: row.id, reason: "NO_HELD_OUT_REFERENCE" }); continue; }
  check(row.query === undefined || id(row.query), "QUERY_ID");
  const queryFor = (tpl) => {
   if (row.query !== undefined) return exportedQuery(raw.queries?.[row.query]);
   check(Array.isArray(raw.frames) && raw.frames.every((f) => f.pose?.every((p) => p.every((v) => v === null || Number.isFinite(v)))), "LANDMARKS");
   // Capture uses the template's dominant-hand coordinate convention; actual signing hand is metadata.
   const clip = extractClip(raw.frames, raw.aspect, tpl.dominantHand, tpl.template.frames);
   return { ...clip, mask: clip.observedMask };
  };
  const evaluate = (tpl) => {
   const result = matchSign(queryFor(tpl), tpl.template);
   check(Number.isFinite(result.score), "SCORE");
   return result.passed(.5);
  };
  // Every attempt counts once; references were fixed before observing these attempts.
  const passed = heldOut.map(evaluate).some(Boolean);
  for (const tpl of templates.filter((tpl) => tpl.signId !== row.signId && tpl.signerId !== row.signerId)) impostors.push(evaluate(tpl));
  const { file: _file, query: _query, consent: _consent, ...metadata } = row;
  rows.push({ ...metadata, passed, chips: row.query === undefined ? chipObservations(raw) : null });
 }
 const by = {};
 for (const key of ["signerId", "signId", "motion", "hands", "dominantHand", "source", "lighting", "distance", "shoulders"]) {
  by[key] = Object.fromEntries([...new Set(rows.map((row) => row[key]))].sort().map((value) => [value, metric(rows.filter((row) => row[key] === value).map((row) => row.passed))]));
 }
 const learners = rows.filter((row) => row.source === "learner");
 const signers = [...new Set(learners.map((row) => row.signerId))];
 const staticBySigner = Object.fromEntries(signers.map((signer) => [signer, new Set(learners.filter((r) => r.signerId === signer && r.motion === "static").map((r) => r.signId)).size]));
 const complete = signers.filter((s) => staticBySigner[s] >= 5).length >= 5 && [1, 2].every((h) => learners.some((r) => r.motion === "dynamic" && r.hands === h)) && ["left", "right"].every((h) => learners.some((r) => r.dominantHand === h)) && learners.some((r) => r.shoulders === "partial");
 const staticRows = learners.filter((r) => r.motion === "static" && r.hands === 1);
 const observed = learners.filter((r) => r.chips !== null);
 let importedLookalike = null;
 if (lookalike) {
  const external = read(lookalike);
  const m = external.matrix?.metrics?.impostor;
  check(external.threshold === .5 && Number.isSafeInteger(m?.total) && Number.isSafeInteger(m.accepted) && m.total >= 0 && m.accepted >= 0 && m.accepted <= m.total, "LOOKALIKE");
  importedLookalike = { accepted: m.accepted, total: m.total, rate: m.total ? m.accepted / m.total : null, reportSha256: createHash("sha256").update(readFileSync(lookalike)).digest("hex"), population: "template replays; separate from learner attempts" };
 }
 return {
  schemaVersion: 1,
  sourceCommit: execFileSync("git", ["rev-parse", "HEAD"], { cwd: website, encoding: "utf8" }).trim(),
  manifestSha256: createHash("sha256").update(JSON.stringify(manifest)).digest("hex"),
  threshold: .5, status: complete ? "DATA_AVAILABLE_REVIEW_REQUIRED" : "BLOCKED_DATA",
  warning: "Small n; attempts from one signer are correlated. Wilson intervals are descriptive, not population confidence. Owner and synthetic samples do not establish real-learner recall. No threshold recommendation or automatic qualification.",
  coverage: { learnerSigners: signers.length, staticSignsBySigner: staticBySigner, minimumCollectionComplete: complete },
  genuine: metric(rows.map((r) => r.passed)), learnerGenuine: metric(learners.map((r) => r.passed)), by,
  impostor: metric(impostors), importedLookalike, excluded, rows,
  thresholds: [
   { name: "ONE_HAND_STATIC_SHAPE", value: .80, n: staticRows.length, genuine: metric(staticRows.map((r) => r.passed)), decision: "KEEP_UNCHANGED_PENDING_OWNER_REVIEW" },
   ...[["frame-edge", .02, "edge"], ["shoulder-visibility", .5, "shoulder"]].map(([name, value, key]) => ({ name, value, n: observed.length, flagged: observed.filter((r) => r.chips[key]).length, genuineFlagged: metric(observed.filter((r) => r.chips[key]).map((r) => r.passed)), decision: "UNCALIBRATED_GUIDANCE_ONLY" })),
  ],
 };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
 try {
  const { values } = parseArgs({ options: { directory: { type: "string" }, lookalike: { type: "string" }, output: { type: "string" } } });
  check(values.directory, "DIRECTORY_REQUIRED");
  const report = await qualifyDirectory(values.directory, { lookalike: values.lookalike });
  const json = `${JSON.stringify(report, null, 2)}\n`;
  if (values.output) writeFileSync(values.output, json); else process.stdout.write(json);
 } catch {
  // Do not echo paths, metadata, or JSON parser excerpts from private inputs.
  process.stderr.write("Camera qualification failed: verify manifest, consent, local paths and landmark format.\n");
  process.exitCode = 1;
 }
}
