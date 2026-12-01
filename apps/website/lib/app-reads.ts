import type { ApiPath } from "./app-session.ts";

/** First reads of the main screens. A page must request exactly this path to receive the early result. */
export const insightsRead = "/api/v1/learning/insights?days=7&page=1";
export const progressRead = "/api/v1/learning/progress?page=1&stage=ALL";
export const progressSummaryRead = "/api/v1/learning/progress/summary?page=1";
export const reviewDueRead = "/api/v1/learning/progress?page=1&stage=REVIEW";
export const categoriesRead = "/api/v1/categories";
export const popularRead = "/api/v1/dictionary/popular?limit=6";
export const conversationsRead = "/api/v1/conversations?page=1&limit=20";
export const topicsRead = "/api/v1/learning/topics?page=1&search=";
export const profileRead = "/api/v1/users/profile";
export const settingsRead = "/api/v1/users/settings";

export function earlyReads(path: string, desktop: boolean): readonly ApiPath[] {
  switch (path) {
    case "/app": return [...(desktop ? [insightsRead, progressRead] as const : []), popularRead, conversationsRead];
    case "/app/tu-dien": return [categoriesRead, topicsRead, progressSummaryRead];
    case "/app/tu-dien/on-tap": return [reviewDueRead];
    case "/app/tu-dien/tien-do": return [insightsRead];
    case "/app/hoi-thoai": return [conversationsRead];
    case "/app/ho-so": return [profileRead, settingsRead];
    default: return [];
  }
}
