type AppRoute = {
  id: string;
  label: string;
  next: `/app${string}`;
  legacy: `/${string}`;
  migrated: boolean;
};

export const desktopRoutes: readonly AppRoute[] = [
  { id: "dashboard", label: "Tổng quan", next: "/app", legacy: "/dashboard", migrated: true },
  { id: "communicate", label: "Giao tiếp", next: "/app/giao-tiep", legacy: "/communicate", migrated: false },
  { id: "dictionary", label: "Thư viện ký hiệu", next: "/app/tu-dien", legacy: "/dictionary", migrated: true },
  { id: "history", label: "Hội thoại", next: "/app/hoi-thoai", legacy: "/history", migrated: false },
];

export const mobileRoutes: readonly AppRoute[] = [
  { id: "home", label: "Trang chủ", next: "/app", legacy: "/dashboard", migrated: true },
  { id: "dictionary", label: "Từ điển", next: "/app/tu-dien", legacy: "/dictionary", migrated: true },
  { id: "history", label: "Lịch sử", next: "/app/hoi-thoai", legacy: "/history", migrated: false },
  { id: "profile", label: "Cá nhân", next: "/app/ho-so", legacy: "/profile", migrated: false },
];

export const dictionaryBrowseRoute = {
  id: "dictionary-browse", label: "Từ điển ký hiệu", next: "/app/tu-dien/kham-pha", legacy: "/dictionary/browse", migrated: true,
} as const satisfies AppRoute;

export const studyingRoute = {
  id: "studying", label: "Đang học", next: "/app/tu-dien/dang-hoc", legacy: "/learn?tab=1", migrated: true,
} as const satisfies AppRoute;

export const learningHistoryRoute = {
  id: "learning-history", label: "Lịch sử học tập", next: "/app/tu-dien/lich-su-hoc-tap", legacy: "/learn/history", migrated: true,
} as const satisfies AppRoute;

export const learningInsightsRoute = {
  id: "learning-insights", label: "Thống kê & mục tiêu", next: "/app/tu-dien/tien-do", legacy: "/learn/insights", migrated: true,
} as const satisfies AppRoute;

export const signCollectionsRoute = {
  id: "collections", label: "Bộ sưu tập", next: "/app/tu-dien/bo-suu-tap", legacy: "/learn?tab=2", migrated: true,
} as const satisfies AppRoute;

export function saveToCollectionHref(entryId: string) {
  return `${signCollectionsRoute.next}/them/${entryId}`;
}

export function learningHistoryHref(id?: string) {
  return id ? `${learningHistoryRoute.next}?entryId=${id}` : learningHistoryRoute.next;
}

export const topicPath = "/app/tu-dien/chu-de";

export function topicHref(id: string, study = false) {
  return `${topicPath}/${id}${study ? "?study=1" : ""}`;
}

export const staffRoute = { id: "admin", label: "Quản trị", next: "/app/quan-tri", legacy: "/admin", migrated: false } as const satisfies AppRoute;

export const appRoutes: readonly AppRoute[] = [
  ...desktopRoutes,
  mobileRoutes[3],
  dictionaryBrowseRoute,
  studyingRoute,
  learningHistoryRoute,
  learningInsightsRoute,
  signCollectionsRoute,
];

export function screenHref(route: AppRoute) {
  return route.migrated ? route.next : `/legacy-web#${route.legacy}`;
}

export function appTitle(path: string, desktop: boolean) {
  if (path === "/app/tu-dien") return "Khám phá ký hiệu";
  if (path === dictionaryBrowseRoute.next) return dictionaryBrowseRoute.label;
  if (path === studyingRoute.next) return studyingRoute.label;
  if (path.startsWith(`${signCollectionsRoute.next}/them/`)) return "Thêm vào bộ";
  if (path.startsWith(`${topicPath}/`)) return "Chủ đề ký hiệu";
  if (/^\/app\/tu-dien\/[a-f0-9]{24}$/i.test(path)) return "Chi tiết ký hiệu";
  const currentRoute = [...(desktop ? [] : mobileRoutes), ...appRoutes, staffRoute]
    .find((route) => path === route.next || (route.next !== "/app" && path.startsWith(`${route.next}/`)));
  return currentRoute?.label ?? "SignVoice";
}
