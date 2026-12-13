import { record } from './auth-session.ts';

export const navigationCountKeys = ['contentReview', 'teachers', 'collections', 'collectionRequests', 'classRequests', 'classInvitations'] as const;
export type NavigationCounts = Partial<Record<typeof navigationCountKeys[number], number>>;

export function decodeNavigationCounts(value: unknown): NavigationCounts {
  const data = record(value);
  if (!data) throw new Error('Invalid navigation counts');
  const counts: NavigationCounts = {};
  for (const key of navigationCountKeys) {
    const count = data[key];
    if (typeof count === 'number' && Number.isSafeInteger(count) && count >= 0) counts[key] = count;
  }
  return counts;
}

export function badgeText(count: number, cap = 99): string {
  return count > cap ? `${cap}+` : String(count);
}
