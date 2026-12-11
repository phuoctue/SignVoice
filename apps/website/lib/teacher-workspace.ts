export const canTeach = (permissions: readonly string[]) => permissions.includes("teacher:use");

export function selectLessonWords<T extends { id: string }>(items: T[], selected: readonly string[] | undefined) {
  return selected === undefined ? items : items.filter(item => selected.includes(item.id));
}
