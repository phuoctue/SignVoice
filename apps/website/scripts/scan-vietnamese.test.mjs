import assert from "node:assert/strict";
import { test } from "node:test";
import { scanSource, unapprovedLiterals } from "./scan-vietnamese.mjs";

test("the guard catches new UI text, attributes and interpolated Vietnamese, excluding comments", () => {
  const source = '// chú thích\nconst node = <p title="Thông tin">Xin chào {`Ảnh ${index + 1}`}</p>;';
  const hits = scanSource(source, "panel.tsx");
  assert.deepEqual(hits.map(hit => hit.text), ["Thông tin", "Xin chào", "Ảnh {value0}"]);
  const allowed = { "panel.tsx": { literals: ["Xin chào"], reason: "Vietnamese sign content" } };
  assert.equal(unapprovedLiterals(hits, allowed).length, 2);
  assert.equal(unapprovedLiterals(scanSource('const label = "Chưa dịch";', "panel.tsx"), allowed).length, 1);
  assert.equal(unapprovedLiterals(hits, { "other.tsx": allowed["panel.tsx"] }).length, 3);
  assert.equal(unapprovedLiterals(hits, { "panel.tsx": {literals: hits.map(hit => hit.text), reason: ""} }).length, 3);
  assert.deepEqual(scanSource('const controls = ["Sau", "Trang sau", `Trang ${page}/${pages}`];', "controls.ts").map(hit => hit.text), ["Sau", "Trang sau", "Trang {value0}/{value1}"]);
});
