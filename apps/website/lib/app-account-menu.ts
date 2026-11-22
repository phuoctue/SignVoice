import { mobileRoutes, screenHref } from "./app-routes.ts";

export function accountMenuLinks(isGuest: boolean) {
  return {
    profile: {
      label: isGuest ? "Dữ liệu khách và thời hạn" : "Hồ sơ",
      href: screenHref(mobileRoutes[3]),
    },
    history: isGuest ? null : { label: "Lịch sử", href: "/legacy-web#/history" },
  };
}
