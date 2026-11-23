type AppRoute = {
  id: string;
  label: string;
  next: `/app${string}`;
  legacy: `/${string}`;
  migrated: boolean;
};

export const desktopRoutes: readonly AppRoute[] = [
  { id: "dashboard", label: "Tổng quan", next: "/app", legacy: "/dashboard", migrated: true },
  { id: "communicate", label: "Giao tiếp", next: "/app/giao-tiep", legacy: "/communicate", migrated: true },
  { id: "dictionary", label: "Thư viện ký hiệu", next: "/app/tu-dien", legacy: "/dictionary", migrated: true },
  { id: "history", label: "Hội thoại", next: "/app/hoi-thoai", legacy: "/history", migrated: true },
];

export const mobileRoutes: readonly AppRoute[] = [
  { id: "home", label: "Trang chủ", next: "/app", legacy: "/dashboard", migrated: true },
  { id: "dictionary", label: "Từ điển", next: "/app/tu-dien", legacy: "/dictionary", migrated: true },
  { id: "history", label: "Lịch sử", next: "/app/hoi-thoai", legacy: "/history", migrated: true },
  { id: "profile", label: "Cá nhân", next: "/app/ho-so", legacy: "/profile", migrated: true },
];

export const profileRoute = mobileRoutes[3];
export const profileEditPath = "/app/ho-so/chinh-sua";
export const passwordPath = "/app/ho-so/mat-khau";
export const privacyPath = "/app/ho-so/quyen-rieng-tu";
export const guestConvertPath = "/app/ho-so/chuyen-tai-khoan";
export const profileSubPaths = ["/app/ho-so/giong-doc", "/app/ho-so/giao-dien", "/app/ho-so/dong-bo", "/app/ho-so/lich-hoc", "/app/ho-so/thong-tin", guestConvertPath];
export const notificationsRoute = {
  id: "notifications", label: "Thông báo", next: "/app/thong-bao", legacy: "/notifications", migrated: true,
} as const satisfies AppRoute;

export const dictionaryBrowseRoute = {
  id: "dictionary-browse", label: "Từ điển ký hiệu", next: "/app/tu-dien/kham-pha", legacy: "/dictionary/browse", migrated: true,
} as const satisfies AppRoute;

export const favoritesRoute = {
  id: "favorites", label: "Ký hiệu yêu thích", next: "/app/tu-dien/yeu-thich", legacy: "/favorites", migrated: true,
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

export const collectionDetailRoute = {
  id: "collection-detail", label: "Chi tiết bộ sưu tập", next: signCollectionsRoute.next, legacy: "/collections", migrated: true,
} as const satisfies AppRoute;

export const collectionDiscoverPath = `${signCollectionsRoute.next}/kham-pha` as const;
export const collectionSharedPath = `${signCollectionsRoute.next}/chia-se` as const;

export function collectionHref(id: string) {
  return `${screenHref(collectionDetailRoute)}/${id}`;
}

export function collectionSharedHref(code: string) {
  return `${collectionSharedPath}/${code}`;
}

export function collectionPersonalHref(id: string) {
  return `${collectionHref(id)}/tu-rieng`;
}

export const reviewPlaceholderRoute = {
  id: "review", label: "Ôn tập", next: "/app/tu-dien/on-tap", legacy: "/learn/quiz", migrated: true,
} as const satisfies AppRoute;

export function saveToCollectionHref(entryId: string) {
  return `${signCollectionsRoute.next}/them/${entryId}`;
}

export function learningHistoryHref(id?: string) {
  return id ? `${learningHistoryRoute.next}?entryId=${id}` : learningHistoryRoute.next;
}

export const topicPath = "/app/tu-dien/chu-de";
export const signToSpeechPath = "/app/giao-tiep/ky-hieu-thanh-giong-noi";
export const speechToSignPath = "/app/giao-tiep/giong-noi-thanh-ky-hieu";

export function topicHref(id: string, study = false) {
  return `${topicPath}/${id}${study ? "?study=1" : ""}`;
}

export const staffRoute = { id: "admin", label: "Quản trị", next: "/app/quan-tri", legacy: "/admin", migrated: true } as const satisfies AppRoute;
export const staffContentPath = "/app/quan-tri/noi-dung";
export const staffUsersPath = "/app/quan-tri/nguoi-dung";
export const adminUsersPath = "/app/quan-tri/tai-khoan";
export const adminRolesPath = "/app/quan-tri/vai-tro";
export const adminDictionaryPath = "/app/quan-tri/tu-dien";
export const adminCategoriesPath = "/app/quan-tri/danh-muc";
export const adminSessionsPath = "/app/quan-tri/phien-dang-nhap";
export const adminCollectionsPath = "/app/quan-tri/bo-suu-tap";
export const adminResourcePaths = [adminUsersPath, adminRolesPath, adminDictionaryPath, adminCategoriesPath, adminSessionsPath, adminCollectionsPath];

export const appRoutes: readonly AppRoute[] = [
  ...desktopRoutes,
  mobileRoutes[3],
  dictionaryBrowseRoute,
  favoritesRoute,
  notificationsRoute,
  reviewPlaceholderRoute,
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
  if (path === signToSpeechPath) return "Ký hiệu thành giọng nói";
  if (path === speechToSignPath) return "Giọng nói thành ký hiệu";
  if (path === staffContentPath || path.startsWith(`${staffContentPath}/`)) return "Quản lý nội dung";
  if (path === staffUsersPath || path.startsWith(`${staffUsersPath}/`)) return "Người dùng";
  if (path === adminUsersPath) return "Tài khoản";
  if (path === adminRolesPath) return "Role & phân quyền";
  if (path === adminDictionaryPath) return "Từ điển";
  if (path === adminCategoriesPath) return "Danh mục";
  if (path === adminSessionsPath) return "Phiên đăng nhập";
  if (path === adminCollectionsPath) return "Bộ sưu tập công khai";
  if (/^\/app\/quan-tri\/bo-suu-tap\/[a-f0-9]{24}$/i.test(path)) return "Kiểm duyệt bộ";
  if (path === dictionaryBrowseRoute.next) return dictionaryBrowseRoute.label;
  if (path === studyingRoute.next) return studyingRoute.label;
  if (path === favoritesRoute.next) return favoritesRoute.label;
  if (path === profileEditPath) return "Chỉnh sửa hồ sơ";
  if (path === passwordPath) return "Đổi mật khẩu";
  if (path === privacyPath) return "Quyền riêng tư";
  if (path === guestConvertPath) return "Chuyển thành tài khoản";
  if (path === profileRoute.next && desktop) return "Hồ sơ";
  if (path === reviewPlaceholderRoute.next || path.startsWith(`${reviewPlaceholderRoute.next}/`)) return reviewPlaceholderRoute.label;
  if (path === collectionDiscoverPath) return "Bộ sưu tập công khai";
  if (/^\/app\/tu-dien\/bo-suu-tap\/chia-se\/[a-f0-9]{32}$/.test(path)) return "Bộ được chia sẻ";
  if (path.startsWith(`${signCollectionsRoute.next}/them/`)) return "Thêm vào bộ";
  if (path.startsWith(`${collectionDetailRoute.next}/`)) {
    if (path.endsWith("/them")) return "Chọn từ thư viện";
    if (path.endsWith("/tu-rieng")) return "Từ riêng đã có";
    return collectionDetailRoute.label;
  }
  if (path.startsWith(`${topicPath}/`)) return "Chủ đề ký hiệu";
  if (/^\/app\/tu-dien\/[a-f0-9]{24}$/i.test(path)) return "Chi tiết ký hiệu";
  const currentRoute = [...(desktop ? [] : mobileRoutes), ...appRoutes, staffRoute]
    .find((route) => path === route.next || (route.next !== "/app" && path.startsWith(`${route.next}/`)));
  return currentRoute?.label ?? "SignVoice";
}
