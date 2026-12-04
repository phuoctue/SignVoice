import { record } from "./auth-session.ts";

const objectId = /^[a-f\d]{24}$/i;

export function decodeInbox(value: unknown) {
  const rows = record(value)?.items;
  if (!Array.isArray(rows)) return;
  return rows.flatMap((raw: unknown) => {
    const row = record(raw);
    if (typeof row?._id !== "string" || !objectId.test(row._id) || typeof row.title !== "string" || typeof row.body !== "string") return [];
    return [{ id: row._id, title: row.title, body: row.body, read: row.read === true, ...(row.kind === 'STUDY_REMINDER' && row.browserReminder === true ? {reminder: true} : {}),
      review: row.kind === "REVIEW", learning: row.route === "/learn" || row.route === "/learn?tab=1", ...(row.route === '/rewards' ? {reward: true} : {}) }];
  });
}

export type Notice = NonNullable<ReturnType<typeof decodeInbox>>[number];
