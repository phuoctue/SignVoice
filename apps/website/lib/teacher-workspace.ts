export const canTeach = (permissions: readonly string[]) => permissions.includes("teacher:use");

export type TeacherSession = {id: string; at: number};

export function decodeTeacherSession(value: string | null): TeacherSession | undefined {
  try {
    const row = JSON.parse(value ?? 'null');
    if (row && typeof row.id === 'string' && /^[a-f\d]{24}$/i.test(row.id) && typeof row.at === 'number' && Number.isFinite(new Date(row.at).getTime()) && row.at > 0) return {id: row.id, at: row.at};
  } catch { /* Optional device history must not block teaching. */ }
}

export function teacherProgress(items: readonly {total: number; sharing: string}[], last: TeacherSession | undefined) {
  return [items.some(item => item.total > 0), Boolean(last), items.some(item => Boolean(item.sharing))];
}

export function selectLessonWords<T extends { id: string }>(items: T[], selected: readonly string[] | undefined) {
  return selected === undefined ? items : items.filter(item => selected.includes(item.id));
}
