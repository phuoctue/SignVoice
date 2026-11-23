import { profileRoute } from "./app-routes.ts";

export function accountMenuLinks(isGuest: boolean) {
  return {
    profile: {
      label: isGuest ? "Dữ liệu khách và thời hạn" : "Hồ sơ",
      href: profileRoute.next,
    },
    history: isGuest ? null : { label: "Lịch sử", href: "/app/hoi-thoai" },
  };
}
