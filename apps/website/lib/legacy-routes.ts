/** Flutter web routes kept alive for bookmarks, notifications and links shared by the Android app. */
const collections = "/app/tu-dien/bo-suu-tap";
const camera = "/app/giao-tiep/ky-hieu-thanh-giong-noi";
const speech = "/app/giao-tiep/giong-noi-thanh-ky-hieu";

const exact = new Map([
  ["/dashboard", "/app"], ["/S08", "/app"],
  ["/communicate", "/app/giao-tiep"],
  ["/sign-to-speech", camera], ["/S09", camera], ["/S10", camera], ["/S11", camera], ["/S12", camera], ["/S13", camera], ["/S14", camera],
  ["/speech-to-sign", speech], ["/S15", speech], ["/S16", speech], ["/S17", speech], ["/S18", speech], ["/S19", speech],
  ["/history", "/app/hoi-thoai"], ["/S20", "/app/hoi-thoai"], ["/S21", "/app/hoi-thoai"],
  ["/dictionary", "/app/tu-dien"], ["/S22", "/app/tu-dien"],
  ["/dictionary/browse", "/app/tu-dien/kham-pha"], ["/S23", "/app/tu-dien/kham-pha"],
  ["/favorites", "/app/tu-dien/yeu-thich"], ["/S24", "/app/tu-dien/yeu-thich"],
  ["/learn", "/app/tu-dien"], ["/learn?tab=0", "/app/tu-dien"],
  ["/learn?tab=1", "/app/tu-dien/dang-hoc"],
  ["/learn?tab=2", collections], ["/learn/personal", collections], ["/collections", collections],
  ["/learn/history", "/app/tu-dien/lich-su-hoc-tap"],
  ["/learn/insights", "/app/tu-dien/tien-do"],
  ["/collections/discover", `${collections}/kham-pha`],
  ["/profile", "/app/ho-so"], ["/S25", "/app/ho-so"],
  ["/profile/edit", "/app/ho-so/chinh-sua"], ["/S26", "/app/ho-so/chinh-sua"],
  ["/change-password", "/app/ho-so/mat-khau"],
  ["/S27", "/app/ho-so/giong-doc"], ["/S28", "/app/ho-so/giao-dien"], ["/S29", "/app/ho-so/dong-bo"],
  ["/S30", "/app/ho-so/quyen-rieng-tu"], ["/S31", "/app/ho-so/thong-tin"],
  ["/study-reminder", "/app/ho-so/lich-hoc"],
  ["/notifications", "/app/thong-bao"],
  ["/admin", "/app/quan-tri"], ["/staff", "/app/quan-tri"],
  ["/staff/content", "/app/quan-tri/noi-dung"], ["/admin/content", "/app/quan-tri/noi-dung"],
  ["/staff/users", "/app/quan-tri/nguoi-dung"],
  ["/admin/users", "/app/quan-tri/tai-khoan"], ["/admin/roles", "/app/quan-tri/vai-tro"],
  ["/admin/dictionary", "/app/quan-tri/tu-dien"], ["/admin/categories", "/app/quan-tri/danh-muc"],
  ["/admin/sessions", "/app/quan-tri/phien-dang-nhap"], ["/admin/collections", "/app/quan-tri/bo-suu-tap"],
]);

const id = "([a-fA-F0-9]{24})";
const dynamic: [RegExp, string][] = [
  [new RegExp(`^/dictionary/${id}$`), "/app/tu-dien/$1"],
  [new RegExp(`^/conversations/${id}$`), "/app/hoi-thoai/$1"],
  [new RegExp(`^/learn/topic/${id}$`), "/app/tu-dien/chu-de/$1"],
  [new RegExp(`^/learn/topic/${id}\\?study=1$`), "/app/tu-dien/chu-de/$1?study=1"],
  [new RegExp(`^/learn/quiz/${id}$`), "/app/tu-dien/on-tap/$1"],
  [new RegExp(`^/learn/history\\?entryId=${id}$`), "/app/tu-dien/lich-su-hoc-tap?entryId=$1"],
  [/^\/collections\/shared\/([a-f0-9]{32})$/, `${collections}/chia-se/$1`],
  [new RegExp(`^/collections/save/${id}$`), `${collections}/them/$1`],
  [new RegExp(`^/collections/${id}$`), `${collections}/$1`],
  [new RegExp(`^/collections/${id}/add$`), `${collections}/$1/them`],
  [new RegExp(`^/collections/${id}/personal$`), `${collections}/$1/tu-rieng`],
  [new RegExp(`^/admin/collections/${id}$`), "/app/quan-tri/bo-suu-tap/$1"],
  [new RegExp(`^/staff/content/${id}$`), "/app/quan-tri/noi-dung/$1"],
  [new RegExp(`^/staff/users/${id}$`), "/app/quan-tri/nguoi-dung/$1"],
];

export function nextRoute(flutterRoute: string): string | undefined {
  const known = exact.get(flutterRoute);
  if (known) return known;
  for (const [pattern, target] of dynamic) {
    if (pattern.test(flutterRoute)) return flutterRoute.replace(pattern, target);
  }
}

/** Read-only page for a shared collection, followed by its 32-hex code. Signing in continues in the app screen above. */
export const publicSharedPath = "/bo-suu-tap/chia-se";

/** Routes that never needed a session. The root script opens them without the sign-in page. */
export const publicRoutes = {
  "/home": "/", "/welcome": "/", "/S01": "/", "/S02": "/", "/S03": "/", "/S04": "/",
  "/login": "/dang-nhap", "/S05": "/dang-nhap",
  "/register": "/dang-ky", "/S06": "/dang-ky",
  "/forgot-password": "/quen-mat-khau", "/S07": "/quen-mat-khau",
  "/dictionary": "/tu-dien", "/S22": "/tu-dien", "/dictionary/browse": "/tu-dien",
};
