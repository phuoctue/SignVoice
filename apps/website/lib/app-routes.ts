type AppRoute = {
  id: string;
  label: string;
  next: `/app${string}`;
  legacy: `/${string}`;
  migrated: boolean;
};

export const appRoutes: readonly AppRoute[] = [
  { id: "home", label: "Trang chủ", next: "/app", legacy: "/dashboard", migrated: true },
  { id: "dictionary", label: "Từ điển", next: "/app/tu-dien", legacy: "/dictionary", migrated: false },
  { id: "review", label: "Ôn tập", next: "/app/on-tap", legacy: "/learn", migrated: false },
  { id: "camera", label: "Camera", next: "/app/camera", legacy: "/sign-to-speech", migrated: false },
  { id: "profile", label: "Hồ sơ", next: "/app/ho-so", legacy: "/profile", migrated: false },
];

export function migratedAppRoute(path: unknown) {
  return appRoutes.find((route) => route.migrated && route.next === path);
}

export function screenHref(route: AppRoute) {
  return route.migrated ? route.next : `/legacy-web#${route.legacy}`;
}
