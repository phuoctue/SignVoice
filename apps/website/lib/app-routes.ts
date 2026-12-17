type AppRoute = {
  id: string;
  label: string;
  next: `/app${string}`;
};

export const desktopRoutes: readonly AppRoute[] = [
  { id: "dashboard", label: "Trang chủ", next: "/app" },
  { id: "communicate", label: "Giao tiếp", next: "/app/giao-tiep" },
  { id: "dictionary", label: "Học tập", next: "/app/tu-dien" },
  { id: "classes", label: "Lớp học", next: "/app/lop-cua-toi" },
  { id: "history", label: "Hội thoại", next: "/app/hoi-thoai" },
  { id: "demo", label: "Quay demo", next: "/app/quay-demo" },
];

export function visibleDesktopRoutes(permissions: readonly string[] = []) {
  return desktopRoutes.filter(route => route.id !== "demo" || permissions.includes("demo:record"));
}

export const mobileRoutes: readonly AppRoute[] = [
  { id: "home", label: "Trang chủ", next: "/app" },
  { id: "dictionary", label: "Học tập", next: "/app/tu-dien" },
  { id: "classes", label: "Lớp học", next: "/app/lop-cua-toi" },
  { id: "history", label: "Lịch sử", next: "/app/hoi-thoai" },
  { id: "profile", label: "Cá nhân", next: "/app/ho-so" },
];

export const profileRoute = mobileRoutes[4];
// TEST-line only: recorders with demo:record also get "Quay demo" in the mobile bottom bar (kept Vietnamese in /en too).
export function visibleMobileRoutes(permissions: readonly string[] = []): readonly AppRoute[] {
  if (!permissions.includes("demo:record")) return mobileRoutes;
  const demo = desktopRoutes.find(route => route.id === "demo")!;
  return [...mobileRoutes.slice(0, 2), demo, ...mobileRoutes.slice(2)];
}

export const profileEditPath = "/app/ho-so/chinh-sua";
export const passwordPath = "/app/ho-so/mat-khau";
export const privacyPath = "/app/ho-so/quyen-rieng-tu";
export const guestConvertPath = "/app/ho-so/chuyen-tai-khoan";
export const profileSubPaths = ["/app/ho-so/giong-doc", "/app/ho-so/giao-dien", "/app/ho-so/dong-bo", "/app/ho-so/lich-hoc", "/app/ho-so/thong-tin", guestConvertPath];
export const notificationsRoute = {
  id: "notifications", label: "Thông báo", next: "/app/thong-bao",
} as const satisfies AppRoute;

export const dictionaryBrowseRoute = {
  id: "dictionary-browse", label: "Từ điển ký hiệu", next: "/app/tu-dien/kham-pha",
} as const satisfies AppRoute;

export const favoritesRoute = {
  id: "favorites", label: "Ký hiệu yêu thích", next: "/app/tu-dien/yeu-thich",
} as const satisfies AppRoute;

export const studyingRoute = {
  id: "studying", label: "Đang học", next: "/app/tu-dien/dang-hoc",
} as const satisfies AppRoute;

export const learningHistoryRoute = {
  id: "learning-history", label: "Lịch sử học tập", next: "/app/tu-dien/lich-su-hoc-tap",
} as const satisfies AppRoute;

export const learningInsightsRoute = {
  id: "learning-insights", label: "Thống kê & mục tiêu", next: "/app/tu-dien/tien-do",
} as const satisfies AppRoute;

export const signCollectionsRoute = {
  id: "collections", label: "Bộ sưu tập", next: "/app/tu-dien/bo-suu-tap",
} as const satisfies AppRoute;

export const collectionDetailRoute = {
  id: "collection-detail", label: "Chi tiết bộ sưu tập", next: signCollectionsRoute.next,
} as const satisfies AppRoute;

export const collectionDiscoverPath = `${signCollectionsRoute.next}/kham-pha` as const;
export const collectionSharedPath = `${signCollectionsRoute.next}/chia-se` as const;

export function collectionHref(id: string) {
  return `${collectionDetailRoute.next}/${id}`;
}

export function collectionSharedHref(code: string) {
  return `${collectionSharedPath}/${code}`;
}

export function collectionPersonalHref(id: string) {
  return `${collectionHref(id)}/tu-rieng`;
}

export const reviewPlaceholderRoute = {
  id: "review", label: "Ôn tập", next: "/app/tu-dien/on-tap",
} as const satisfies AppRoute;

export const todayReviewRoute = {
  id: "review-today", label: "Ôn hôm nay", next: "/app/tu-dien/on-tap/hom-nay",
} as const satisfies AppRoute;

export const mistakesNotebookRoute = {
  id: "mistakes", label: "Sổ lỗi", next: "/app/tu-dien/so-loi",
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

/** One screen with two modes. The plain path opens the camera mode. */
export function isCommunicatePath(path: string) {
  return path === "/app/giao-tiep" || path === signToSpeechPath || path === speechToSignPath;
}

/** Learning hub and dictionary browse already show the favorites link beside the dictionary shortcut. */
export function hasHeaderFavoritesAction(path: string) {
  const normalized = path.replace(/^\/en(?=\/|$)/, "") || "/";
  return normalized === "/app/tu-dien" || normalized === studyingRoute.next || normalized === dictionaryBrowseRoute.next;
}

export function topicHref(id: string, study = false) {
  return `${topicPath}/${id}${study ? "?study=1" : ""}`;
}

export const staffRoute = { id: "admin", label: "Quản trị", next: "/app/quan-tri" } as const satisfies AppRoute;
export const staffContentPath = "/app/quan-tri/noi-dung";
export const staffUsersPath = "/app/quan-tri/nguoi-dung";
export const adminUsersPath = "/app/quan-tri/tai-khoan";
export const adminRolesPath = "/app/quan-tri/vai-tro";
export const adminDictionaryPath = "/app/quan-tri/tu-dien";
export const adminCategoriesPath = "/app/quan-tri/danh-muc";
export const adminSessionsPath = "/app/quan-tri/phien-dang-nhap";
export const adminCollectionsPath = "/app/quan-tri/bo-suu-tap";
export const adminThemesPath = "/app/quan-tri/giao-dien";
export const adminResourcePaths = [adminUsersPath, adminRolesPath, adminDictionaryPath, adminCategoriesPath, adminSessionsPath, adminCollectionsPath];

export const appRoutes: readonly AppRoute[] = [
  ...desktopRoutes,
  profileRoute,
  dictionaryBrowseRoute,
  favoritesRoute,
  notificationsRoute,
  reviewPlaceholderRoute,
  studyingRoute,
  learningHistoryRoute,
  learningInsightsRoute,
  signCollectionsRoute,
];

export function appTitle(path: string, desktop: boolean) {
  if (path === "/app/tu-dien") return "Khám phá ký hiệu";
  if (path === "/app/phan-thuong") return "Phần thưởng";
  if (isCommunicatePath(path)) return appIntros.communicateTitle;
  if (path === "/app/quan-tri/duyet-noi-dung") return "Duyệt nội dung";
  if (path === "/app/quan-tri/hoc-tap") return "Quản trị học tập";
  if (path === "/app/quan-tri/phan-thuong") return "Quản trị phần thưởng";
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
  if (path === todayReviewRoute.next) return todayReviewRoute.label;
  if (path === mistakesNotebookRoute.next) return mistakesNotebookRoute.label;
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

/** Page introductions shared with the session preview. */
export const appIntros = {
  home: "Hôm nay bạn muốn giao tiếp như thế nào?",
  communicateTitle: "Giao tiếp hai chiều",
  communicate: "Chuyển đổi linh hoạt giữa nhận diện ký hiệu qua camera và giọng nói / văn bản.",
  dictionaryTitle: "Học ký hiệu theo chủ đề",
  dictionary: "Chọn một chủ đề gần gũi. Xem ảnh, video và học từng nhóm 10 từ.",
} as const;
