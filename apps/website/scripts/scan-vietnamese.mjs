import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import parser from "next/dist/compiled/babel/parser.js";

const vietnamese = /[ÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐàáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/;
const normalized = text => text.replace(/\s+/g, " ").trim();

/** Parse source so comments and regexes never become UI literals. */
export function scanSource(source, file) {
  const ast = parser.parse(source, { sourceType: "module", plugins: ["typescript", "jsx"] });
  const hits = [];
  function visit(node, parent) {
    if (!node || typeof node !== "object") return;
    let text;
    if (node.type === "StringLiteral" || node.type === "JSXText") text = node.value;
    if (node.type === "TemplateLiteral") text = node.quasis.map((part, index) =>
      (part.value.cooked ?? part.value.raw) + (index < node.expressions.length ? `{value${index}}` : "")).join("");
    if (text && (vietnamese.test(text) || /^(?:Sau|Trang sau|Trang \{value\d\}(?:\/\{value\d\})?)$/.test(normalized(text)))) {
      hits.push({ file, line: node.loc.start.line, text: normalized(text), start: node.start, end: node.end, type: node.type, attribute: parent?.type === "JSXAttribute" });
    }
    for (const [key, value] of Object.entries(node)) {
      if (["loc", "comments", "leadingComments", "trailingComments", "innerComments", "tokens", "extra"].includes(key)) continue;
      if (Array.isArray(value)) for (const item of value) visit(item, node);
      else if (value && typeof value === "object") visit(value, node);
    }
  }
  visit(ast);
  return hits;
}

export function unapprovedLiterals(hits, allowlist) {
  return hits.filter(hit => {
    const allowed = allowlist[hit.file];
    return !allowed?.reason?.trim() || !allowed.literals?.includes(hit.text);
  });
}

export function scanWebsite(root) {
  const hits = [];
  function walk(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(absolute);
      else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
        const file = path.relative(root, absolute).replaceAll("\\", "/");
        hits.push(...scanSource(fs.readFileSync(absolute, "utf8"), file));
      }
    }
  }
  for (const directory of ["app", "components", "lib"]) walk(path.join(root, directory));
  return hits;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const allowlist = JSON.parse(fs.readFileSync(new URL("./vietnamese-allowlist.json", import.meta.url), "utf8"));
  const unapproved = unapprovedLiterals(scanWebsite(root), allowlist);
  for (const hit of unapproved) console.error(`${hit.file}:${hit.line}: ${hit.text}`);
  console.log(`Vietnamese literal guard: ${unapproved.length} unapproved`);
  process.exitCode = unapproved.length ? 1 : 0;
}
