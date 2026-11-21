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
  { id: "dictionary", label: "Thư viện ký hiệu", next: "/app/tu-dien", legacy: "/dictionary", migrated: false },
  { id: "history", label: "Hội thoại", next: "/app/hoi-thoai", legacy: "/history", migrated: false },
];

export const mobileRoutes: readonly AppRoute[] = [
  { id: "home", label: "Trang chủ", next: "/app", legacy: "/dashboard", migrated: true },
  { id: "dictionary", label: "Từ điển", next: "/app/tu-dien", legacy: "/dictionary", migrated: false },
  { id: "history", label: "Lịch sử", next: "/app/hoi-thoai", legacy: "/history", migrated: false },
  { id: "profile", label: "Cá nhân", next: "/app/ho-so", legacy: "/profile", migrated: false },
];

export const appRoutes: readonly AppRoute[] = [
  ...desktopRoutes,
  mobileRoutes[3],
];

export function migratedAppRoute(path: unknown) {
  return appRoutes.find((route) => route.migrated && route.next === path);
}

export function screenHref(route: AppRoute) {
  return route.migrated ? route.next : `/legacy-web#${route.legacy}`;
}
