import vi from "../../messages/vi/admin.ts";

export type AdminKey = keyof typeof vi;
export type AdminTranslate = (key: AdminKey, values?: Record<string, string | number>) => string;

const exact = new Map<string, AdminKey>();
const patterns: { key: AdminKey; regex: RegExp; params: string[] }[] = [];
for (const [key, value] of Object.entries(vi) as [AdminKey, string][]) {
  const params = [...value.matchAll(/\{(v\d+)\}/g)].map(match => match[1]);
  if (!params.length) exact.set(value, key);
  else if (value.replace(/\{v\d+\}/g, "").trim().length >= 4) {
    const pattern = value.split(/\{v\d+\}/g).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("([\\s\\S]*?)");
    patterns.push({ key, regex: new RegExp(`^${pattern}$`), params });
  }
}

/** Localises UI copy returned by existing shared helpers; callers keep content and audit fields separate. */
export function translateAdminLabel(t: AdminTranslate, value: string): string {
  if (Object.prototype.hasOwnProperty.call(vi, value)) return t(value as AdminKey);
  const key = exact.get(value);
  if (key) return t(key);
  for (const pattern of patterns) {
    const match = pattern.regex.exec(value);
    if (match) return t(pattern.key, Object.fromEntries(pattern.params.map((param, index) => [param, match[index + 1]])));
  }
  return value;
}
