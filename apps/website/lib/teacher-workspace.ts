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

export type TeacherCardMode = 'overview' | 'prepare' | 'present';

export type TeacherActionKey = 'teacherTeachThis' | 'teacherPrepare' | 'presentAction' | 'teacherStartPresentation';

export function teacherLessonView(collectionId: string | null | undefined, presenting: boolean): 'lesson' | 'prepare-picker' | 'present-picker' {
  if (collectionId && /^[a-f\d]{24}$/i.test(collectionId)) return 'lesson';
  return presenting ? 'present-picker' : 'prepare-picker';
}

export function teacherCardDestinations(
  id: string,
  mode: TeacherCardMode,
  ownership: 'owned' | 'granted',
): { primary: { href: string; labelKey: TeacherActionKey }; secondary: { href: string; labelKey: TeacherActionKey } } {
  const prepareHref = `/app/giao-vien/chuan-bi?collection=${id}`;
  const presentHref = `/app/giao-vien/trinh-chieu?collection=${id}`;
  if (mode === 'present') {
    return {
      primary: { href: presentHref, labelKey: 'teacherStartPresentation' },
      secondary: { href: prepareHref, labelKey: 'teacherPrepare' },
    };
  }
  if (mode === 'prepare') {
    return {
      primary: { href: prepareHref, labelKey: 'teacherPrepare' },
      secondary: { href: presentHref, labelKey: 'presentAction' },
    };
  }
  return ownership === 'granted'
    ? {
        primary: { href: presentHref, labelKey: 'teacherTeachThis' },
        secondary: { href: prepareHref, labelKey: 'teacherPrepare' },
      }
    : {
        primary: { href: prepareHref, labelKey: 'teacherTeachThis' },
        secondary: { href: `/app/tu-dien/bo-suu-tap/${id}`, labelKey: 'teacherPrepare' },
      };
}

export function selectLessonWords<T extends { id: string }>(items: T[], selected: readonly string[] | undefined) {
  return selected === undefined ? items : items.filter(item => selected.includes(item.id));
}

export function collectionInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  if (words.length === 1) return Array.from(words[0]).slice(0, 2).join('').toLocaleUpperCase('vi');
  return `${Array.from(words[0])[0] ?? ''}${Array.from(words[1])[0] ?? ''}`.toLocaleUpperCase('vi');
}
