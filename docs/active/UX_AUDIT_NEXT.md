# Báo cáo Audit UI/UX — SignVoice Web (`apps/website`)

- **Ngày audit:** 2026-11-24 (Runbook C — Pha 1)
- **Phạm vi:** Toàn bộ `apps/website` gồm Landing (`/`), Từ điển công khai (`/tu-dien`), Auth (`/dang-nhap`, `/dang-ky`, `/quen-mat-khau`, `/dat-lai-mat-khau`), App Shell, Trang chủ (`/app`, bao gồm chế độ Khách), Từ điển & Học tập (`/app/tu-dien/*`), Bộ sưu tập (`/app/tu-dien/bo-suu-tap/*`), Hội thoại (`/app/hoi-thoai/*`), Giao tiếp (`/app/giao-tiep/*`), Hồ sơ & Cài đặt (`/app/ho-so/*`), Thông báo (`/app/thong-bao`), Quản trị (`/app/quan-tri/*`).
- **Ngoài phạm vi (bỏ qua theo yêu cầu):** `/app/tu-dien/dang-hoc` ("Đang học") và `/app/tu-dien/on-tap` (quiz placeholder). Không đề xuất thay đổi luồng nghiệp vụ hoặc API.
- **Ảnh bằng chứng:** 86 ảnh chụp tại `E:\WorkSpace\SignVoice\Image` với tiền tố `UX-` (bao phủ sáng/tối × desktop `1440×900` / mobile `390×844` + chế độ Khách), kết hợp đo tự động tương phản WCAG AA, tràn ngang, kích thước vùng chạm, phân cấp heading, font, ảnh, console warning và `prefers-reduced-motion`.
- **Nguyên tắc thiết kế mục tiêu:** Giữ nguyên hệ màu thương hiệu landing (`--blue: #3567eb`, `--page`, `--surface`, `--border`, `--card-glow`, nền tối `#05071a` / `#0a0e28`) và nhận diện SignVoice; nâng độ đồng nhất thị giác giữa Landing/Auth và khu vực `/app/*` mà không làm giảm accessibility hay hiệu năng.

---

## Design tokens chuẩn (chốt ở Đợt 1 — `UX-W1`)

Nguồn chuẩn duy nhất đặt tại `apps/website/app/theme-tokens.css` và ánh xạ sang `--ui-*` tại `apps/website/app/(app)/app-ui.css` để các đợt 2A–2D chỉ cần tái sử dụng, không tự khai báo mã màu/bo góc cứng:

| Nhóm | Token gốc (`theme-tokens.css`) | Token app (`app-ui.css`) | Giá trị chuẩn (Light / Dark) |
| --- | --- | --- | --- |
| **Font & Type** | `--font`, `--text-xs..3xl`, `--weight-regular..extrabold` | `--font-sans: var(--font)` | `"Be Vietnam Pro"` duy nhất (`400 500`, `600 700`, `800 900`, `font-display: optional`; bỏ `SignVoice Roboto`) |
| **Màu thương hiệu** | `--blue`, `--brand-primary`, `--brand-primary-fg`, `--brand-primary-text`, `--brand-primary-soft`, `--brand-primary-soft-fg` | `--ui-primary`, `--ui-primary-foreground`, `--ui-primary-text`, `--ui-primary-container`, `--ui-on-primary-container` | Primary `#2958d8` / `#93b4ff`; Text `#1d4ed8` / `#93b4ff` (`>= 5.1:1` trên nền tint); Soft `#e5edff` / `#1d2b57` |
| **Màu ngữ nghĩa** | `--teal*`, `--success*`, `--warning*`, `--danger*` | `--ui-teal*`, `--ui-success*`, `--ui-warning*`, `--ui-destructive*` | Teal `#0d7c72`/`#5eead4` (chữ `#fff`/`#042f2c`, text `#0f665a`/`#5eead4`); Success `#0f7a46`/`#47cc88`; Warning `#b45309`/`#fbbf24`; Danger `#ba1a1a`/`#dc2626` |
| **Bề mặt & Ảnh** | `--page`, `--canvas`, `--surface`, `--surface-elevated`, `--surface-chip`, `--media-surface`, `--media-muted`, `--track-bg` | `--ui-background`, `--ui-muted`, `--ui-card`, `--ui-popover`, `--ui-chip`, `--ui-media-surface`, `--ui-media-muted`, `--ui-primary-track` | Page `#f8fafc`/`#05071a`; Card `#fff`/`#0a0e28`; Media `#f1f5fb`/`#131a3a` + chữ `#475569`/`#a6b4d6` |
| **Viền & Focus** | `--border`, `--border-subtle`, `--border-strong`, `--hover-border`, `--focus` | `--ui-border`, `--ui-input`, `--ui-hover-border`, `--ui-ring` | Border `#dce4f2` / `rgba(255,255,255,.10)`; Hover `#9fb5df` / `rgba(58,110,242,.50)`; Focus `#1e40af` / `#8db2ff` |
| **Bo góc** | `--radius-xs`, `--radius-chip`, `--radius-control`, `--radius-media`, `--radius-card`, `--radius-panel`, `--radius-pill` | `--ui-radius-*` | `8px` / `10px` / `12px` / `16px` / `20px` / `28px` / `999px` |
| **Bóng & Độ sâu** | `--card-glow`, `--elevation-card`, `--elevation-popover`, `--elevation-dialog` | `--ui-shadow-card`, `--ui-shadow-popover`, `--ui-shadow-dialog` | Đồng bộ `--card-glow` Landing cho thẻ chính (desktop/mobile), popover và dialog |
| **Khoảng cách & Chạm** | `--space-1..10`, `--touch-min`, `--press-target` | Dùng trực tiếp `var(--space-*)`, `var(--touch-min)` | Bậc `4/8/12/16/20/24/32/40px`; vùng chạm tối thiểu `44px` (`--touch-min`) |
| **Chuyển động** | `--motion-fast`, `--motion-base`, `--motion-ease` | Gated `@media (prefers-reduced-motion: no-preference)` + tắt phòng vệ ở `reduce` | `160ms` / `220ms` / `cubic-bezier(.22,1,.36,1)` |

---

## Tóm tắt điều hành

| Chỉ số đo tự động (86 màn) | Kết quả | Nhận xét nhanh |
| --- | --- | --- |
| Tràn ngang (`scrollWidth > innerWidth`) | **0/86** | Không có lỗi tràn ngang trên `1440px` và `390px`. |
| Lỗi tương phản WCAG AA thật | **5 vị trí P1** | 3 vị trí chữ/nền thấp dưới `4.5:1` + 2 vị trí hộp ảnh nền trắng cứng trong dark mode (chữ trắng trên nền `#f1f3fb` gần như vô hình). |
| Trang thiếu `<h1>` (`h1 = 0`) | **4 nhóm route** | `/app/hoi-thoai`, `/app/ho-so`, `/app/ho-so/chinh-sua`, `/app/ho-so/quyen-rieng-tu`, `/app` khách mobile. |
| Vùng chạm `< 44px` trên mobile | **100% màn mobile** | Nút header landing (`38px`), nút icon header app (`40px`), filter chips (`36px`), nút CTA nhỏ (`32–36px`). |
| Xung đột hệ font & token | **Toàn bộ `/app/*`** | Landing/Auth dùng `Be Vietnam Pro` + `--card-glow`; `/app/*` đổi sang `SignVoice Roboto` (`.woff`) + viền xám phẳng `#c5c6d0`. |
| Console preload warning | **Mọi màn `/app/*`** | `be-vietnam-pro-600.woff2` và `signvoice-mark.svg` được preload nhưng không dùng ngay trong `/app/*`. |
| Chuyển động khi `prefers-reduced-motion: reduce` | **0 animation chạy** | Cơ chế tắt animation chính hoạt động tốt, nhưng thiếu đồng bộ micro-transition ở card/switch/dialog. |

### Tổng hợp số lượng phát hiện theo mức ưu tiên
- **P1 (Ảnh hưởng dùng được / đọc được — 9 mục):** `UX-01`, `UX-02`, `UX-03`, `UX-13`, `UX-14`, `UX-15`, `UX-16`, `UX-19`, `UX-20`.
- **P2 (Nhất quán / thẩm mỹ — 13 mục):** `UX-04`, `UX-05`, `UX-06`, `UX-07`, `UX-08`, `UX-09`, `UX-10`, `UX-11`, `UX-12`, `UX-17`, `UX-21`, `UX-22`, `UX-24`.
- **P3 (Tinh chỉnh hoàn thiện — 6 mục):** `UX-18`, `UX-23`, `UX-25`, `UX-26`, `UX-27`, `UX-28`.

---

## Nhóm việc 1 — Design Token, Khoảng cách & Typography (`WS-1`)

> Mục tiêu: Đưa toàn bộ `/app/*` về cùng ngôn ngữ thị giác tinh gọn, sắc nét và dịu mắt như Landing/Auth; loại bỏ nền cứng lỗi dark mode và chuẩn hóa hệ token.

### `UX-01` — Hộp ảnh từ vựng & chủ đề dùng nền trắng cứng `#f1f3fb` trong dark mode (chữ trắng mất hút)
- **Mức ưu tiên:** **P1**
- **Trang:** Trang chủ `/app` (mobile & desktop), Trung tâm học `/app/tu-dien`, Chi tiết chủ đề `/app/tu-dien/chu-de/[id]`.
- **Ảnh chụp:** `UX-app-home-mobile-dark.png`, `UX-dict-hub-desktop-dark.png`, `UX-dict-hub-mobile-dark.png`, `UX-dict-topic-desktop-light.png`.
- **Mô tả:** `.app-home` khai báo `--home-photo: #f1f3fb` nhưng không ghi đè ở dark mode; `.hub-photo`, `.learn-topic-cover`, `.learn-word-photo` gán cứng `background: #f1f3fb; color: #475569`. Trên `UX-app-home-mobile-dark.png`, dòng chữ `"Chưa có ảnh"` và biểu tượng bên trong nhận màu sáng `#f8fafc` trên nền `#f1f3fb` → gần như vô hình; trên `UX-dict-hub-desktop-dark.png`, ba ô ảnh trắng chói bật hẳn khỏi nền thẻ tối `#0a0e28`.
- **Đề xuất sửa cụ thể:** Dùng một token chung `--ui-media-surface: light-dark(#f1f5fb, #131a3a)` và `--ui-media-muted: light-dark(#475569, #a6b4d6)` trong `app-ui.css`, thay toàn bộ `#f1f3fb` cứng ở `home.css` và `learning-hub.css`.
- **File dự kiến:** `apps/website/app/(app)/app-ui.css`, `apps/website/app/(app)/app/home.css`, `apps/website/app/(app)/app/tu-dien/learning-hub.css`.

### `UX-02` — Hai hệ font xung đột (`Be Vietnam Pro` vs `SignVoice Roboto .woff`) giữa Landing/Auth và `/app/*`
- **Mức ưu tiên:** **P1** (đọc dấu tiếng Việt + nhất quán thương hiệu + preload thừa)
- **Trang:** Toàn bộ `/app/*` so với `/` và `/dang-nhap`.
- **Ảnh chụp:** `UX-landing-desktop-light.png`, `UX-auth-login-desktop-light.png` vs `UX-app-home-desktop-light.png`, `UX-dict-hub-desktop-dark.png`.
- **Mô tả:** Landing, Auth, `/tu-dien`, skeleton `.app-session-preview` và toast Sonner dùng `Be Vietnam Pro` (`woff2`), còn `.app-ui-scope` ép `font-family: "SignVoice Roboto", Roboto, Arial, sans-serif` (định dạng `.woff` cũ). Khi chuyển từ `/dang-nhap` vào `/app`, toàn bộ chữ nhảy font; dấu tiếng Việt trên chữ đậm `800` của Roboto dày và bí hơn `Be Vietnam Pro`.
- **Đề xuất sửa cụ thể:** Thống nhất dùng `var(--font)` (`"Be Vietnam Pro"`) cho toàn bộ `.app-ui-scope`, bổ sung trọng số `500` hoặc tinh chỉnh scale `400 / 600 / 700` đồng bộ giữa Landing và App, bỏ tải 3 file `roboto-*.woff` dư thừa.
- **File dự kiến:** `apps/website/app/fonts.css`, `apps/website/app/(app)/app-ui.css`.

### `UX-04` — Độ vênh bề mặt & sắc độ giữa Landing (`--blue`, `--border`, `--card-glow`) và App (`--ui-primary`, `--ui-border`)
- **Mức ưu tiên:** **P2**
- **Trang:** Toàn bộ `/app/*` (rõ nhất khi so `UX-public-dict-desktop-light.png` với `UX-dict-browse-desktop-light.png`, `UX-app-home-desktop-light.png`).
- **Ảnh chụp:** `UX-public-dict-desktop-light.png`, `UX-dict-browse-desktop-light.png`, `UX-app-home-desktop-light.png`, `UX-app-home-desktop-dark.png`.
- **Mô tả:** Landing dùng viền xanh nhạt `--border` (`#dce4f2` / `rgba(255,255,255,.08)`), màu nhấn `--blue` (`#3567eb`) và bóng thẻ tinh tế `--card-glow`. Trong khi đó `.app-ui-scope` dùng viền xám lạnh cứng `#c5c6d0` (light) / `#45464f` (dark) và `box-shadow: none`, khiến giao diện bên trong app trông thô và phẳng hơn hẳn trang công khai.
- **Đề xuất sửa cụ thể:** Ánh xạ `--ui-primary` light về `#2958d8` / `--blue` (đảm bảo tương phản `>= 4.5:1` với chữ trắng), ánh xạ `--ui-border` về `var(--border)` (hoặc `light-dark(#d8e1f0, rgba(255,255,255,.11))`), thêm `box-shadow: var(--card-glow)` nhẹ cho thẻ chính (`.home-card`, `.account-card`, `.conv-table-card`, `.qt-card`, `.lib-card`).
- **File dự kiến:** `apps/website/app/(app)/app-ui.css`, `apps/website/app/theme-tokens.css`.

### `UX-05` — Rất nhiều mã màu cứng rời rạc (4 sắc teal, 3 sắc xanh lá, 2 sắc cảnh báo) và bo góc không thống nhất
- **Mức ưu tiên:** **P2**
- **Trang:** `/app`, `/app/giao-tiep/*`, `/app/tu-dien/*`, `/app/ho-so/*`.
- **Ảnh chụp:** `UX-app-home-mobile-light.png`, `UX-communicate-speech-desktop-light.png`, `UX-profile-appearance-desktop-dark.png`.
- **Mô tả:** Màu teal bị lặp bằng 4 mã khác nhau (`#087f6e`, `#087f73`, `#0d9488`, `#14b8a6`); bo góc thẻ/nút/chip trộn lẫn `8px`, `10px`, `12px`, `13px`, `14px`, `16px`, `18px`, `20px`, `22px`, `28px`. Đặc biệt nút `"Cho phép microphone"` dùng nền sáng `#14b8a6` chữ tối `#042f2c` lệch hoàn toàn cực tính so với nút `"Cho phép camera"` nền xanh đậm chữ trắng.
- **Đề xuất sửa cụ thể:** Khai báo bộ token ngữ nghĩa tập trung trong `app-ui.css` (`--ui-teal`, `--ui-teal-fg`, `--ui-success`, `--ui-warning`, `--ui-radius-chip: 10px`, `--ui-radius-control: 12px`, `--ui-radius-card: 20px`) và chuẩn hóa `.comm-btn-teal` sang `#0d7c72` chữ trắng `#ffffff` (đạt tương phản `>= 5.0:1`, đồng cực tính với nút camera).
- **File dự kiến:** `apps/website/app/(app)/app-ui.css`, `apps/website/app/(app)/app/home.css`, `apps/website/app/(app)/app/giao-tiep/giao-tiep.css`, `apps/website/app/(app)/app/ho-so/account.css`.

### `UX-06` — Độ rộng cột đọc quá lớn trên desktop ở Thông báo, Hồ sơ bảo mật và Hội thoại
- **Mức ưu tiên:** **P2**
- **Trang:** `/app/thong-bao`, `/app/ho-so/quyen-rieng-tu`, `/app/ho-so/mat-khau`.
- **Ảnh chụp:** `UX-notifications-desktop-light.png`, `UX-profile-privacy-desktop-light.png`, `UX-profile-password-desktop-light.png`.
- **Mô tả:** Cuối `account.css` (dòng 175–176) có quy tắc ghi đè `.account-inbox.account-inbox { max-width: none; }` và `.account-privacy.account-privacy { max-width: none; }`, làm danh sách thông báo và form mật khẩu kéo giãn hết ~1360px màn hình desktop; mắt người đọc phải quét rất xa từ trái sang phải để tới công tắc switch ở mép phải.
- **Đề xuất sửa cụ thể:** Giới hạn `max-width: 820px; margin-inline: auto;` cho `.account-inbox`, `.account-privacy`, `.account-password` (tương đương `.account-narrow` / `.account-reminder`), giúp dòng đọc gọn trong 65–80 ký tự và công tắc switch không bị tách rời nhãn.
- **File dự kiến:** `apps/website/app/(app)/app/ho-so/account.css`.

---

## Nhóm việc 2 — Component Dùng chung & App Shell (`WS-2`)

> Mục tiêu: Giảm trùng lặp component/CSS giữa các phân hệ, đồng bộ thanh điều hướng, breadcrumb, icon và thẻ nội dung.

### `UX-07` — Thiếu nút chuyển Sáng/Tối nhanh trong App Shell và menu tài khoản
- **Mức ưu tiên:** **P2**
- **Trang:** Toàn bộ `/app/*`.
- **Ảnh chụp:** `UX-landing-desktop-light.png` (có nút trăng/mặt trời trên header) vs `UX-app-home-desktop-light.png`, `UX-app-home-desktop-dark.png`.
- **Mô tả:** Landing và Auth cho đổi Sáng/Tối bằng 1 chạm ngay trên header; vào `/app/*`, người dùng phải đi 3 bước (`Avatar → Hồ sơ → Giao diện & Trợ năng → Sáng/Tối`).
- **Đề xuất sửa cụ thể:** Thêm mục đổi giao diện nhanh (hoặc nút icon Sáng/Tối chuẩn `44×44px`) trong `AppShell` (header desktop cạnh chuông thông báo hoặc dòng đầu trong `DropdownMenu` tài khoản), dùng chung logic lưu `localStorage["signvoice-theme"]` của `ThemeToggle`.
- **File dự kiến:** `apps/website/components/app-shell.tsx`, `apps/website/components/ui/site-navigation.tsx`.

### `UX-08` — Breadcrumb trên desktop thiếu tầng trung gian ở Từ điển/Bộ sưu tập; thanh điều hướng đáy mobile thiếu đường viền phân tách
- **Mức ưu tiên:** **P2**
- **Trang:** `/app/tu-dien/*`, `/app/tu-dien/bo-suu-tap/[id]`, `/app/tu-dien/bo-suu-tap/kham-pha`, mọi màn mobile có bottom nav.
- **Ảnh chụp:** `UX-collections-detail-desktop-dark.png`, `UX-dict-browse-desktop-light.png`, `UX-app-home-mobile-dark.png`, `UX-profile-mobile-dark.png`.
- **Mô tả:** Trên `UX-collections-detail-desktop-dark.png`, breadcrumb chỉ hiện `SignVoice > Giao tiếp khi đi khám` mà thiếu cấp `Bộ sưu tập` (trong khi `/app/ho-so/*`, `/app/quan-tri/*`, `/app/giao-tiep/*` đều có cấp trung gian). Trên mobile dark/light, `<nav data-testid="app-nav">` không có `border-t border-border`, khiến thanh đáy dính liền vào thẻ nội dung đang cuộn phía trên.
- **Đề xuất sửa cụ thể:** Bổ sung cấp trung gian `Thư viện ký hiệu` / `Bộ sưu tập` trong `app-shell.tsx`; thêm `border-t border-border shadow-[0_-4px_16px_var(--shadow)]` cho mobile bottom nav.
- **File dự kiến:** `apps/website/components/app-shell.tsx`, `apps/website/app/(app)/app-ui.css`.

### `UX-09` — Trộn lẫn 3 bộ icon khác nét (`lucide-react`, `MaterialIcon`, custom SVG) trong cùng một danh sách
- **Mức ưu tiên:** **P2**
- **Trang:** `/app/ho-so`, `/app/tu-dien` (LearningTabs), `/app/thong-bao`, `/app/quan-tri`.
- **Ảnh chụp:** `UX-profile-desktop-light.png`, `UX-dict-hub-desktop-dark.png`, `UX-notifications-desktop-light.png`.
- **Mô tả:** Cùng một cột trong `Hồ sơ` nhưng `Chỉnh sửa hồ sơ` + `Quyền riêng tư` dùng `lucide-react` (nét mảnh tròn) còn 5 dòng dưới dùng `MaterialIcon` (nét vuông dày). Thanh `LearningTabs` cũng trộn `Compass`/`ChartNoAxesCombined` (Lucide) với `school_outlined` (MaterialIcon).
- **Đề xuất sửa cụ thể:** Thống nhất một bộ icon (`lucide-react` `strokeWidth={1.85}` đã có sẵn trong bundle hoặc chuẩn hóa cùng một bộ trong `ui-app`) cho toàn bộ `/app/*`, đặc biệt ở `AccountGroups`, `LearningTabs`, `NotificationsPage`.
- **File dự kiến:** `apps/website/app/(app)/app/ho-so/page.tsx`, `apps/website/app/(app)/app/tu-dien/learn-controls.tsx`, `apps/website/app/(app)/app/thong-bao/page.tsx`.

### `UX-10` — Kỹ thuật negative margin (`margin-top: -26px / -18px`) và 4 bản sao riêng lẻ của nút "Làm mới" / bộ lọc chip / ô tìm kiếm
- **Mức ưu tiên:** **P2**
- **Trang:** `/app`, `/app/tu-dien/*`, `/app/hoi-thoai`, `/app/quan-tri/*`.
- **Ảnh chụp:** `UX-app-home-desktop-light.png`, `UX-dict-hub-desktop-dark.png`, `UX-conversations-desktop-dark.png`, `UX-admin-hub-desktop-light.png`.
- **Mô tả:** Mỗi phân hệ tự viết CSS riêng cho thanh làm mới (`.home-toolbar` `-26px`, `.hub-toolbar` `-26px`, `.conv-toolbar` `-18px`, `.qt-refresh-btn`), làm nút "Làm mới" lơ lửng lệch hàng so với tiêu đề trang; 5 phân hệ tự lặp lại CSS ô tìm kiếm, chip lọc và thanh progress bar. Đồng thời trong `account.css` dòng 159–171, `.account-chip` bị khai báo chồng 2 lần với kiểu xung đột (`border-radius: 999px` rồi ghi đè thành `10px`).
- **Đề xuất sửa cụ thể:** Tách bộ primitive dùng chung trong `components/ui-app/` (gồm `PageHeader` đặt tiêu đề trái + nút Làm mới phải trên cùng 1 hàng bỏ negative margin, `FilterChip`, `SearchBar`, `LinearProgress`) và dọn khai báo trùng `.account-chip`.
- **File dự kiến:** `apps/website/components/ui-app/`, `apps/website/app/(app)/app/home.css`, `apps/website/app/(app)/app/tu-dien/learning-hub.css`, `apps/website/app/(app)/app/hoi-thoai/hoi-thoai.css`, `apps/website/app/(app)/app/ho-so/account.css`.

### `UX-11` — Chênh lệch chiều cao thẻ và bố cục trống mất cân đối ở Trang chủ `/app`, Bộ sưu tập `[id]` và Quản trị `/app/quan-tri`
- **Mức ưu tiên:** **P2**
- **Trang:** `/app`, `/app/tu-dien/bo-suu-tap/[id]`, `/app/quan-tri`.
- **Ảnh chụp:** `UX-app-home-desktop-light.png`, `UX-collections-detail-desktop-dark.png`, `UX-admin-hub-desktop-light.png`.
- **Mô tả:**
  - `/app`: Lưới `.home-learning-grid` dùng `align-items: start`, làm thẻ `"Hoạt động 7 ngày"` ngắn bằng một nửa `"Mục tiêu hôm nay"` để lại khoảng trắng lớn bên dưới.
  - `/app/tu-dien/bo-suu-tap/[id]`: Hai thẻ từ cạnh nhau có nút `"Sửa ghi chú"` và `"Chỉnh sửa từ riêng"` lệch trục ngang do một thẻ có dòng ghi chú, thẻ kia không.
  - `/app/quan-tri`: 5 thẻ số liệu xếp lưới 3 cột tạo lỗ trống 1/3 ở góc phải hàng 2.
- **Đề xuất sửa cụ thể:** Đổi `.home-learning-grid` sang `align-items: stretch` (căn giữa nội dung trạng thái trống trong thẻ hoạt động); biến thẻ từ bộ sưu tập thành `display: flex; flex-direction: column` với `margin-top: auto` cho cụm nút hành động; dùng `grid-template-columns: repeat(auto-fit, minmax(190px, 1fr))` cho dải 5 thẻ KPI quản trị trên desktop rộng.
- **File dự kiến:** `apps/website/app/(app)/app/home.css`, `apps/website/app/(app)/app/tu-dien/bo-suu-tap/collection-detail.css`, `apps/website/app/(app)/app/quan-tri/quan-tri.css`.

### `UX-12` — Khối xin quyền Microphone chiếm trọn nửa trên màn hình desktop, đẩy vùng nhập văn bản xuống dưới mép màn hình
- **Mức ưu tiên:** **P2**
- **Trang:** `/app/giao-tiep/giong-noi-thanh-ky-hieu`.
- **Ảnh chụp:** `UX-communicate-speech-desktop-light.png`, `UX-communicate-speech-desktop-dark.png`.
- **Mô tả:** Trên `1440×900`, khối `"Cho phép sử dụng microphone"` cao ~600px nằm dọc phía trên khiến vùng `"Văn bản & ký hiệu"` (công cụ có thể dùng ngay không cần micro) bị cắt mất ngay rìa dưới màn hình.
- **Đề xuất sửa cụ thể:** Khi chưa cấp quyền micro, thu gọn khối xin quyền thành thẻ banner ngang gọn (orb nhỏ `48px` bên trái + mô tả ngắn + 1 nút `"Cho phép microphone"` bên phải) phía trên workspace nhập văn bản để người dùng gõ và xem ký hiệu ngay trên màn hình đầu tiên mà không phải cuộn.
- **File dự kiến:** `apps/website/app/(app)/app/giao-tiep/giong-noi-thanh-ky-hieu/page.tsx`, `apps/website/app/(app)/app/giao-tiep/giao-tiep.css`.

---

## Nhóm việc 3 — Trạng thái Trống, Loading, Lỗi & Skeleton (`WS-3`)

> Mục tiêu: Biến trạng thái chờ/trống/lỗi thành trải nghiệm tin cậy, có phân cấp hành động rõ và không giật bố cục (CLS).

### `UX-13` — Màn hình khóa/kiểm tra Khách hiển thị tiêu đề sai ngữ cảnh và 3 nút viền giống hệt nhau không có phân cấp CTA
- **Mức ưu tiên:** **P1**
- **Trang:** `/app` (chế độ Khách khi kiểm tra/lỗi trạng thái), `/app/ho-so` (Khách).
- **Ảnh chụp:** `UX-app-home-guest-desktop-light.png`, `UX-app-home-guest-mobile-light.png`, `UX-profile-guest-desktop-light.png`.
- **Mô tả:** Khi mất kết nối kiểm tra phiên khách, tiêu đề vẫn ghi `"Đang kiểm tra phiên dùng thử"` trong khi dòng dưới báo `"Không thể kiểm tra trạng thái. Vui lòng kiểm tra kết nối."`. Cả 3 nút (`Thử lại`, `Đăng nhập tài khoản có sẵn`, `Thoát chế độ khách`) cùng dùng kiểu pill outline giống hệt nhau, xen kẽ bởi 2 đoạn giải thích chính sách dài khiến người dùng khó chọn hành động chính.
- **Đề xuất sửa cụ thể:** Đổi tiêu đề tương ứng trạng thái lỗi (`"Chưa kiểm tra được phiên dùng thử"`); đặt `Thử lại` làm nút `variant="default"` (primary), `Đăng nhập tài khoản có sẵn` làm `variant="outline"`, `Thoát chế độ khách` làm `variant="ghost"` nguy hiểm nhẹ; gom phần giải thích chính sách 7 ngày / sao lưu 3 tháng vào mục `<details>` `"Chi tiết"` để giảm nhiễu chữ.
- **File dự kiến:** `apps/website/components/guest-area.tsx`, `apps/website/components/guest-area.css`.

### `UX-14` — Thiếu skeleton đồng bộ trên hầu hết trang danh sách (chỉ có thanh progress 4px mỏng) gây nhảy bố cục khi tải
- **Mức ưu tiên:** **P1** (trải nghiệm cảm nhận & CLS)
- **Trang:** `/app/tu-dien`, `/app/tu-dien/bo-suu-tap`, `/app/hoi-thoai`, `/app/thong-bao`, `/app/quan-tri/*`.
- **Ảnh chụp:** `UX-dict-hub-desktop-dark.png`, `UX-notifications-desktop-light.png`, `UX-admin-hub-desktop-light.png`.
- **Mô tả:** Chỉ có `/app` (`home-skeleton-card`) và `/app/tu-dien/kham-pha` có skeleton thẻ; các màn còn lại chỉ hiện 1 đường xanh `4px` (`.lib-progress` / `.qt-progress`) trên nền trống hoàn toàn rồi bật toàn bộ danh sách xuống cùng lúc.
- **Đề xuất sửa cụ thể:** Tạo component `<ListSkeleton variant="card-grid | rows | stats" count={...} />` dùng chung (tôn trọng `prefers-reduced-motion: reduce` bằng màu nền tĩnh không shimmer) cho Trung tâm học, Bộ sưu tập, Hội thoại, Thông báo và Quản trị.
- **File dự kiến:** `apps/website/components/ui-app/`, `apps/website/app/(app)/app/tu-dien/page.tsx`, `apps/website/app/(app)/app/hoi-thoai/page.tsx`, `apps/website/app/(app)/app/thong-bao/page.tsx`, `apps/website/app/(app)/app/quan-tri/admin-resource-workspace.tsx`.

### `UX-17` — Thẻ thông báo chưa đọc và đã đọc gần như không phân biệt được bằng mắt thường
- **Mức ưu tiên:** **P2**
- **Trang:** `/app/thong-bao`.
- **Ảnh chụp:** `UX-notifications-desktop-light.png`, `UX-notifications-desktop-dark.png`, `UX-notifications-mobile-dark.png`.
- **Mô tả:** Thông báo chưa đọc (`"Đến giờ ôn tập ký hiệu"`) và đã đọc (`"Từ điển vừa cập nhật"`) có cùng nền trắng, cùng viền, cùng màu icon — chỉ khác rất nhẹ độ đậm tiêu đề và chữ nhỏ `"Chưa đọc"`.
- **Đề xuất sửa cụ thể:** Cho `.account-notification[data-read="false"]` nền nhấn nhẹ `color-mix(in srgb, var(--ui-primary) 5%, var(--ui-card))`, vạch nhấn trái `3px solid var(--ui-primary)` và chấm tròn nhỏ `8px` bên phải (ẩn khỏi screen reader vì đã có chữ `"Chưa đọc"`).
- **File dự kiến:** `apps/website/app/(app)/app/ho-so/account.css`, `apps/website/app/(app)/app/thong-bao/page.tsx`.

### `UX-18` — Màn `/app/ho-so/giao-dien` cho chỉnh Cỡ chữ & Tương phản cao nhưng không có hiệu lực trên web, dễ gây hiểu nhầm lỗi
- **Mức ưu tiên:** **P3**
- **Trang:** `/app/ho-so/giao-dien`.
- **Ảnh chụp:** `UX-profile-appearance-desktop-light.png`, `UX-profile-appearance-desktop-dark.png`.
- **Mô tả:** Các chip cỡ chữ chỉ hiện số trần `14 / 16 / 18 / 20 / 22 / 24` không có đơn vị (`px`), và khi người dùng bấm chọn hoặc bật `"Tương phản cao"`, giao diện web không đổi gì — chỉ có hộp ghi chú cuối trang giải thích mới chỉ lưu đồng bộ cho Android/Flutter.
- **Đề xuất sửa cụ thể:** Thêm nhãn đơn vị rõ ràng (`14px`–`24px`) + tách trực quan 2 nhóm có tiêu đề phụ: `"Áp dụng ngay trên trình duyệt"` (Chủ đề Sáng/Tối/Hệ thống) và `"Đồng bộ cho ứng dụng SignVoice (Android / Flutter)"` (Cỡ chữ, Tương phản cao), hoặc áp dụng thêm `data-contrast="high"` + biến `--app-font-scale` ngay trên `.app-ui-scope` (chỉ CSS, không đổi API).
- **File dự kiến:** `apps/website/app/(app)/app/ho-so/giao-dien/page.tsx`, `apps/website/app/(app)/app/ho-so/account.css`.

---

## Nhóm việc 4 — Microcopy Tiếng Việt Nhất quán (`WS-4`)

> Mục tiêu: Thuật ngữ thống nhất xuyên suốt Desktop/Mobile, tự nhiên, thân thiện với người khiếm thính/người mới học, bỏ từ lai tiếng Anh hoặc mã hệ thống.

### `UX-21` — Thuật ngữ điều hướng và nút hành động không nhất quán giữa Desktop, Mobile và các phân hệ
- **Mức ưu tiên:** **P2**
- **Trang:** App Shell, `/app`, `/app/hoi-thoai`, `/app/tu-dien`, `/app/ho-so`, `/app/quan-tri`.
- **Ảnh chụp:** `UX-app-home-desktop-light.png`, `UX-app-home-mobile-light.png`, `UX-conversations-desktop-dark.png`, `UX-conversations-mobile-light.png`, `UX-admin-hub-desktop-light.png`, `UX-profile-mobile-dark.png`.
- **Mô tả:**
  1. Cùng 1 công cụ: Desktop & Hub gọi `"Giọng nói thành ký hiệu"`, nhưng thẻ mobile `/app` lại gọi `"Giọng nói → Hình ảnh"`.
  2. Cùng 1 nút tải lại: `"Cập nhật tổng quan"` (`/app`), `"Làm mới"` (`/app/tu-dien`, `/app/quan-tri`), `"Tải lại"` (`/app/hoi-thoai`), `"Làm mới bộ công khai"` (`/app/tu-dien/bo-suu-tap/kham-pha`).
  3. Cùng 1 mục điều hướng: Desktop gọi `"Hội thoại"`, Mobile gọi `"Lịch sử"`; Desktop gọi `"Thư viện ký hiệu"`, vào trang `/app/tu-dien` tiêu đề breadcrumb lại là `"Khám phá ký hiệu"`.
  4. Quản trị trộn Anh-Việt: `"Role & phân quyền"`, `"gán role"`, `"Tạo role tùy chỉnh"` trong khi đường dẫn là `/vai-tro` và tiêu đề trang con là `"Vai trò"`.
  5. Mobile Hồ sơ hiện mã kỹ thuật nội bộ `"Quản trị viên · ADMIN"` (`.account-role-code`) cho người dùng cuối.
  6. Trang `/app` mobile có emoji `"Minh Anh 👋"` trong khi desktop không dùng emoji ở bất kỳ tiêu đề nào.
- **Đề xuất sửa cụ thể:**
  - Thống nhất tên công cụ mobile thành `"Giọng nói → Ký hiệu"`.
  - Thống nhất nhãn nút tải lại thành `"Làm mới"` trên toàn bộ `/app/*`.
  - Thay `"Role"` → `"Vai trò"` trong mô tả thẻ và tiêu đề `/app/quan-tri`.
  - Ẩn mã enum `.account-role-code` (`ADMIN` / `STAFF` / `USER`) trên cả mobile lẫn desktop.
  - Bỏ emoji `👋` ở tiêu đề chào mobile `/app` để đồng giọng điệu trang nhã với desktop và Landing.
- **File dự kiến:** `apps/website/app/(app)/app/page.tsx`, `apps/website/app/(app)/app/hoi-thoai/page.tsx`, `apps/website/app/(app)/app/quan-tri/quan-tri-data.ts`, `apps/website/app/(app)/app/ho-so/page.tsx`, `apps/website/lib/app-routes.ts`.

### `UX-22` — Câu chữ kỹ thuật ở hộp OAuth đăng nhập và thông báo Android trên màn Thông báo
- **Mức ưu tiên:** **P2**
- **Trang:** `/dang-nhap`, `/dang-ky`, `/app/thong-bao`.
- **Ảnh chụp:** `UX-auth-login-desktop-light.png`, `UX-auth-login-mobile-dark.png`, `UX-notifications-desktop-light.png`.
- **Mô tả:**
  - Trên `/dang-nhap`, khi chưa kiểm tra được OAuth hiện dòng `"Không tải được trạng thái Google/Facebook. Đăng nhập email vẫn khả dụng."` nghe mang tính chẩn đoán kỹ thuật.
  - Trên `/app/thong-bao`, hộp banner lớn `"Thông báo trên màn hình điện thoại dùng trong ứng dụng Android. Bạn vẫn có thể xem thông báo tại đây."` lặp lại nổi bật ngay trên danh sách thông báo mỗi lần mở.
- **Đề xuất sửa cụ thể:**
  - Đổi thông báo OAuth thành: `"Đăng nhập Google/Facebook tạm thời chưa sẵn sàng. Bạn vẫn có thể dùng email."`
  - Biến thông báo Android thành ghi chú phụ gọn (`font-size: 13px`) đặt dưới khối `"Lịch học của bạn"` thay vì banner lớn chắn danh sách hộp thư.
- **File dự kiến:** `apps/website/components/auth-shell.tsx`, `apps/website/app/(app)/app/thong-bao/page.tsx`.

---

## Nhóm việc 5 — Tương phản WCAG AA, Focus & Ngữ nghĩa Heading (`WS-5`)

> Mục tiêu: 0 lỗi tương phản WCAG AA trên mọi trạng thái sáng/tối, mỗi trang có đúng 1 `<h1>` rõ ngữ nghĩa và vòng focus đồng nhất.

### `UX-03` — 3 lỗi tương phản WCAG AA thật (`ratio < 4.5:1`) trên chế độ sáng
- **Mức ưu tiên:** **P1**
- **Trang:** `/app/tu-dien/kham-pha` (nút `"Thử lại"` trên hộp lỗi hồng), `/app/ho-so` (nhãn vai trò `"Quản trị viên"` / `"Người dùng"`), `/app` mobile (nhãn hướng hội thoại `"Ký hiệu → Giọng nói"` và `"Giọng nói → Ký hiệu"`).
- **Ảnh chụp:** `UX-dict-browse-desktop-light.png`, `UX-dict-browse-mobile-light.png`, `UX-profile-desktop-light.png`, `UX-profile-guest-desktop-light.png`, `UX-app-home-mobile-light.png`.
- **Mô tả:** Kết quả đo tự động:
  1. `lib-text-btn` `"Thử lại"` trên nền lỗi `rgb(244, 232, 234)`: `rgb(37, 99, 235)` → **4.33:1** (`< 4.5:1`).
  2. `.account-identity small` `"Quản trị viên"` / `"Người dùng"` trên nền `rgb(229, 236, 253)`: `rgb(37, 99, 235)` → **4.37:1** (`< 4.5:1`).
  3. `.home-conversation-kind` trên mobile light: `"Ký hiệu → Giọng nói"` → **4.32:1**, `"Giọng nói → Ký hiệu"` → **4.12:1** (`< 4.5:1`).
- **Đề xuất sửa cụ thể:** Dùng `--ui-primary-text` (`#1d4ed8` ở light, ratio `>= 6.1:1` trên nền nhạt) cho mọi chữ/nút chữ màu xanh đặt trên nền có tint (`lib-text-btn`, `.account-identity small`, `.home-conversation-kind[data-direction="sign"]`), và dùng `#0f665a` (`>= 5.8:1`) cho `--home-teal` ở light mode.
- **File dự kiến:** `apps/website/app/(app)/app/tu-dien/library.css`, `apps/website/app/(app)/app/ho-so/account.css`, `apps/website/app/(app)/app/home.css`.

### `UX-15` — 4 nhóm trang trong `/app/*` không có thẻ `<h1>` nào (`h1Count = 0`), còn các trang khác lại có 2 thẻ `<h1>`
- **Mức ưu tiên:** **P1** (Accessibility — WCAG 1.3.1 / điều hướng screen reader)
- **Trang:** `h1 = 0`: `/app/hoi-thoai`, `/app/ho-so`, `/app/ho-so/chinh-sua`, `/app/ho-so/quyen-rieng-tu`, `/app` (khách mobile). `h1 = 2`: `/app/tu-dien` (`Khám phá ký hiệu` ở header + `Học ký hiệu theo chủ đề` ở main), `/app/giao-tiep`, v.v.
- **Ảnh chụp:** `UX-conversations-desktop-dark.png`, `UX-profile-desktop-light.png`, `UX-dict-hub-desktop-dark.png`.
- **Mô tả:** `AppShell` chỉ xuất `<h1>` khi trang gọi `<AppHeaderContent title="..." />`; nếu trang không truyền `title` thì hiện `<span className="app-page-title-fallback">` → trang không có `<h1>`. Ngược lại, khi trang vừa truyền `title` vào header vừa đặt `<h1>` trong `<main>`, trang có 2 thẻ `<h1>` cạnh tranh nhau.
- **Đề xuất sửa cụ thể:** Quy ước rõ ràng: breadcrumb/topbar của `AppShell` chỉ dùng `<span>` (hoặc chỉ dùng `<h1>` duy nhất khi trang không tự render `<h1>` nội dung); đảm bảo mỗi route trong `/app/*` có **đúng 1 `<h1>`** rõ ràng (ví dụ thêm `<h1>Hồ sơ</h1>`, `<h1>Lịch sử hội thoại</h1>` hoặc cho `app-page-title-fallback` dùng `<h1>` ở trang chi tiết đơn giản).
- **File dự kiến:** `apps/website/components/app-shell.tsx`, `apps/website/app/(app)/app/hoi-thoai/page.tsx`, `apps/website/app/(app)/app/ho-so/page.tsx`.

### `UX-16` — Kiểu vòng `:focus-visible` không nhất quán giữa các file CSS và bị ẩn nhãn trực quan ở form đổi mật khẩu
- **Mức ưu tiên:** **P1** (Keyboard accessibility)
- **Trang:** Toàn bộ `/app/*`, đặc biệt `/app/ho-so/mat-khau`, `/app/tu-dien/*`.
- **Ảnh chụp:** `UX-profile-password-desktop-light.png`, `UX-profile-edit-desktop-light.png`.
- **Mô tả:** `globals.css` đặt `:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }`, nhưng `account.css` / `learning-hub.css` / `guest-area.css` tự ghi đè thành `outline: 2px solid var(--ui-ring); outline-offset: 2px;`, còn `hoi-thoai.css` lại dùng `outline-offset: -1px`. Đồng thời `account.css` dòng 177 ẩn trực quan `<label>` của `.account-password-field` (chỉ còn placeholder), nên khi gõ vào ô mật khẩu người dùng không còn thấy tên trường.
- **Đề xuất sửa cụ thể:** Định nghĩa 1 quy tắc focus chuẩn tại `.app-ui-scope :focus-visible` (`outline: 2px solid var(--ui-ring); outline-offset: 2px; border-radius` kế thừa) và bỏ các quy tắc lặp lại rải rác; hiển thị lại `<label>` rõ ràng phía trên 3 ô mật khẩu ở `/app/ho-so/mat-khau` giống form Auth.
- **File dự kiến:** `apps/website/app/(app)/app-ui.css`, `apps/website/app/(app)/app/ho-so/account.css`, `apps/website/app/(app)/app/ho-so/mat-khau/page.tsx`.

---

## Nhóm việc 6 — Responsive, Mobile & Vùng chạm (`WS-6`)

> Mục tiêu: Đạt vùng chạm `>= 44×44px` trên toàn bộ thiết bị cảm ứng, không che/cắt tiêu đề và không làm mất mục điều hướng trên mobile.

### `UX-19` — Header mobile trang `/app/tu-dien` nhồi 5 nút icon làm cắt cụt tiêu đề (`"Khám phá ký hi..."`) và ẩn mất 2 tab Tiến độ & Lịch sử học tập
- **Mức ưu tiên:** **P1**
- **Trang:** `/app/tu-dien` (mobile `390×844`).
- **Ảnh chụp:** `UX-dict-hub-mobile-light.png`, `UX-dict-hub-mobile-dark.png`.
- **Mô tả:**
  1. Thanh tiêu đề mobile nhồi 5 nút icon liên tiếp (`Từ điển`, `Làm mới`, `Yêu thích`, `Thông báo`, `Avatar`) khiến tiêu đề `"Khám phá ký hiệu"` bị cắt còn `"Khám phá ký hi..."`.
  2. Quy tắc `learning-hub.css` dòng 159 (`.hub-tabs a:nth-child(n+4) { display: none; }`) ẩn hoàn toàn tab `"Tiến độ"` và `"Lịch sử học tập"` trên mobile, khiến người dùng không thấy đường vào trực tiếp từ thanh tab.
- **Đề xuất sửa cụ thể:**
  - Chuyển `.hub-tabs` trên mobile thành thanh chip/tab cuộn ngang (`overflow-x: auto; scroll-snap-type: x proximity; flex-wrap: nowrap`) hiển thị đủ cả 5 tab (hoặc nhóm 2 lối tắt `Tiến độ` + `Lịch sử học tập` thành hàng phụ ngay dưới 3 tab chính).
  - Rút bớt nút trên topbar mobile `/app/tu-dien` (đưa nút `"Làm mới"` và lối tắt `"Yêu thích"` / `"Tra từ điển"` vào thanh thao tác phụ dưới tiêu đề hoặc menu tràn `...`) để tiêu đề hiển thị nguyên vẹn.
- **File dự kiến:** `apps/website/components/app-shell.tsx`, `apps/website/app/(app)/app/tu-dien/learning-hub.css`, `apps/website/app/(app)/app/tu-dien/learn-controls.tsx`.

### `UX-20` — Vùng chạm dưới chuẩn `44×44px` trên hàng loạt nút header, chip lọc và nút CTA mobile
- **Mức ưu tiên:** **P1** (Mobile usability / WCAG 2.5.5)
- **Trang:** Landing mobile (`38px`), Public `/tu-dien` mobile (`38px`), Auth mobile (`38–40px`), App Shell header mọi trang (`size-10 = 40px`), chip lọc `/app/tu-dien/kham-pha` & `/app/hoi-thoai` (`36px`), nút hành động thẻ `/app` mobile (`32px`), nút `+`/`-` cỡ chữ ở `/app/giao-tiep/giong-noi-thanh-ky-hieu` (`40px`).
- **Ảnh chụp:** `UX-landing-mobile-light.png`, `UX-auth-login-mobile-dark.png`, `UX-app-home-mobile-light.png`, `UX-conversations-mobile-light.png`, `UX-dict-browse-mobile-light.png`.
- **Mô tả:** Đo tự động ghi nhận 3–13 phần tử `< 44px` trên mỗi màn hình mobile (cụ thể: `.mast-icon`/`.mast-login` `38px`, `iconAction` `40×40px`, `.lib-chip`/`.conv-chip` `36px`, `.home-feature-button` `32px`, `.auth-eye-btn` `40px`, `.conv-icon-btn` `40px`).
- **Đề xuất sửa cụ thể:** Nâng tối thiểu lên `44px` ở breakpoint mobile cho `.mast-icon`, `.mast-login`, `iconAction` (`size-11`), `.lib-chip`, `.conv-chip`, `.conv-icon-btn`, `.comm-icon-btn`, `.auth-eye-btn`, `.home-feature-button` (`min-height: 44px`).
- **File dự kiến:** `apps/website/app/globals.css`, `apps/website/components/app-shell.tsx`, `apps/website/app/(auth)/auth.css`, `apps/website/app/(app)/app/home.css`, `apps/website/app/(app)/app/tu-dien/library.css`, `apps/website/app/(app)/app/hoi-thoai/hoi-thoai.css`, `apps/website/app/(app)/app/giao-tiep/giao-tiep.css`.

### `UX-23` — Form đăng nhập mobile lặp 2 nút chuyển sang Đăng ký; menu di động Landing không đóng khi bấm ra ngoài
- **Mức ưu tiên:** **P3**
- **Trang:** `/dang-nhap` (mobile), `/` và `/tu-dien` (mobile).
- **Ảnh chụp:** `UX-auth-login-mobile-dark.png`, `UX-landing-mobile-light.png`.
- **Mô tả:** Trên `UX-auth-login-mobile-dark.png`, người dùng vừa có thanh tab `Đăng nhập | Đăng ký` ở đầu thẻ vừa có dòng `"Chưa có tài khoản? Đăng ký"` ngay phía dưới nút Đăng nhập, kéo dài chiều cao form khiến nút `"Khám phá bản dùng thử"` chạm sát mép đáy màn hình. Trên Landing mobile, `<details className="mobile-navigation">` không tự đóng khi chạm vùng trống bên ngoài.
- **Đề xuất sửa cụ thể:** Khi thanh tab `Đăng nhập | Đăng ký` đang hiển thị trên mobile, ẩn dòng chuyển đổi lặp lại phía dưới nút submit; bổ sung listener `pointerdown` ngoài `menu.current` trong `site-navigation.tsx` để tự đóng menu di động.
- **File dự kiến:** `apps/website/components/auth-shell.tsx`, `apps/website/app/(auth)/auth.css`, `apps/website/components/ui/site-navigation.tsx`.

### `UX-24` — Vị trí cụm phân trang và nút "Xóa tất cả hội thoại" lơ lửng trên màn Hội thoại mobile & desktop
- **Mức ưu tiên:** **P2**
- **Trang:** `/app/hoi-thoai`.
- **Ảnh chụp:** `UX-conversations-desktop-dark.png`, `UX-conversations-mobile-light.png`.
- **Mô tả:** Nút `"Xóa tất cả hội thoại"` căn phải lẻ loi bên dưới dòng `"Hiển thị [20 v]"`, nằm rất gần khu vực thao tác phân trang dễ bấm nhầm trên mobile.
- **Đề xuất sửa cụ thể:** Đặt `"Hiển thị"` bên trái và cụm phân trang bên phải trên cùng 1 hàng chân bảng; đưa nút `"Xóa tất cả hội thoại"` lên góc phải thanh tiêu đề danh sách (hoặc tách thành 1 hàng riêng có khoảng cách `margin-top: 24px` và viền nhẹ) để tránh bấm nhầm khi chuyển trang.
- **File dự kiến:** `apps/website/app/(app)/app/hoi-thoai/page.tsx`, `apps/website/app/(app)/app/hoi-thoai/hoi-thoai.css`.

---

## Nhóm việc 7 — Chuyển động nhẹ & `prefers-reduced-motion` (`WS-7`)

> Mục tiêu: Giữ giao diện mượt mà, có phản hồi vật lý tinh tế ở hover/active/dialog/switch, và tuyệt đối tôn trọng `prefers-reduced-motion: reduce`.

### `UX-25` — Công tắc gạt (`role="switch"`), thẻ tương tác và hộp thoại trong `/app/*` chuyển trạng thái giật cục (không có transition)
- **Mức ưu tiên:** **P3**
- **Trang:** `/app/thong-bao`, `/app/ho-so/giao-dien`, `/app/ho-so/lich-hoc`, `/app/tu-dien/*`, `/app/quan-tri/*`.
- **Ảnh chụp:** `UX-notifications-desktop-light.png`, `UX-profile-appearance-desktop-dark.png`, `UX-profile-desktop-light.png`.
- **Mô tả:** `.account-switch-row input::before` nhảy vị trí tức thì bằng `margin-inline-start: auto` (không animatable), các thẻ `.account-tile`, `.home-card`, `.hub-grid > a`, `.qt-card` đổi màu nền ngay lập tức không có `transition`, trong khi Landing lại có `transition: ... var(--motion-fast) ease`.
- **Đề xuất sửa cụ thể:** Chuyển nút tròn của `.account-switch-row input::before` sang `transform: translateX(0)` → `translateX(22px)` kèm `transition: transform 160ms cubic-bezier(.22,1,.36,1)`; thêm `transition: background-color 150ms ease, border-color 150ms ease, box-shadow 150ms ease` cho thẻ tương tác & chip trong `@media (prefers-reduced-motion: no-preference)`; thêm quy tắc phòng vệ `@media (prefers-reduced-motion: reduce) { .app-ui-scope *, .app-ui-scope *::before, .app-ui-scope *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; } }` (giữ nguyên `.home-progress` / `.lib-progress` tĩnh).
- **File dự kiến:** `apps/website/app/(app)/app-ui.css`, `apps/website/app/(app)/app/ho-so/account.css`.

### `UX-26` — Thuộc tính CSS không hợp lệ `size: 40px;` trong `library.css`
- **Mức ưu tiên:** **P3**
- **Trang:** `/app/tu-dien/kham-pha`.
- **Ảnh chụp:** `UX-dict-browse-desktop-light.png`.
- **Mô tả:** `library.css` dòng 183 có `size: 40px;` (thuộc tính chỉ dành cho `@page`, bị trình duyệt bỏ qua) nằm ngay trên `width: 40px; height: 40px;`.
- **Đề xuất sửa cụ thể:** Xóa dòng `size: 40px;` và nâng lên `width: 44px; height: 44px;` đồng bộ với nhóm việc vùng chạm `WS-6`.
- **File dự kiến:** `apps/website/app/(app)/app/tu-dien/library.css`.

---

## Nhóm việc 8 — Ảnh, LCP & Tài nguyên Tải trước (`WS-8`)

> Mục tiêu: Loại bỏ cảnh báo preload thừa trên toàn bộ `/app/*`, tối ưu LCP và tránh layout shift ảnh trên trang công khai lẫn app.

### `UX-27` — Preload `be-vietnam-pro-600.woff2` (và `signvoice-mark.svg`) gây cảnh báo trình duyệt trên mọi màn `/app/*`
- **Mức ưu tiên:** **P3** (hiệu năng tải ban đầu & sạch console)
- **Trang:** Toàn bộ `/app/*` (đo tự động ghi nhận warning trên 100% màn `/app/*`).
- **Ảnh chụp:** `UX-app-home-desktop-light.png`, `UX-admin-hub-desktop-light.png` (kèm console telemetry `warn=1..3`).
- **Mô tả:** `app/layout.tsx` dòng 28 luôn chèn `<link rel="preload" href={headingFont.pathname} as="font" ... />` cho toàn bộ website; vì `.app-ui-scope` đang ép sang `SignVoice Roboto` nên font preload không được dùng trong vài giây đầu → Chrome cảnh báo lãng phí băng thông. Ngoài ra `signvoice-mark.svg` cũng báo preload chưa dùng ở các trang con khi sidebar dùng SVG inline.
- **Đề xuất sửa cụ thể:** Khi thực hiện `WS-1` (`UX-02`: thống nhất `Be Vietnam Pro` cho cả `/app/*`), cảnh báo `be-vietnam-pro-600.woff2` sẽ tự hết; đồng thời kiểm tra xóa/điều kiện hóa preload thừa cho `signvoice-mark.svg` nếu có hoặc tái dùng `signvoice-mark.svg` làm logo trong sidebar `AppShell` để đồng nhất thương hiệu & tận dụng cache trình duyệt.
- **File dự kiến:** `apps/website/app/layout.tsx`, `apps/website/components/app-shell.tsx`.

### `UX-28` — Ảnh tham khảo trong `giong-noi-thanh-ky-hieu` thiếu `width`/`height` nội tại và tỷ lệ khung cố định dễ gây nhảy khung (CLS)
- **Mức ưu tiên:** **P3**
- **Trang:** `/app/giao-tiep/giong-noi-thanh-ky-hieu` (khi hiển thị `ReferenceImages`).
- **Ảnh chụp:** `UX-communicate-speech-desktop-light.png` (kèm kiểm tra mã nguồn `giong-noi-thanh-ky-hieu/page.tsx` dòng 60–64).
- **Mô tả:** Thẻ `<img src={urls[safeIndex]} alt=... loading="lazy" />` trong `ReferenceImages` chưa có thuộc tính `width`/`height` và `decoding="async"`, phụ thuộc hoàn toàn vào container CSS để tránh CLS khi chuyển ảnh.
- **Đề xuất sửa cụ thể:** Bổ sung `width={480} height={270} decoding="async"` và giữ `aspect-ratio: 16 / 9` ổn định trên `.comm-gallery-frame`, đồng thời thêm `fetchPriority="high"` cho ảnh đầu tiên trên khung hero/từ điển công khai nếu hiển thị trên nếp gấp (above-the-fold).
- **File dự kiến:** `apps/website/app/(app)/app/giao-tiep/giong-noi-thanh-ky-hieu/page.tsx`, `apps/website/app/(app)/app/giao-tiep/giao-tiep.css`, `apps/website/components/ui/entry-cards.tsx`.

---

## Kế hoạch chia việc song song cho Pha 2 (không xung đột file)

Các nhóm việc được thiết kế để có thể chia **4–5 worker chạy song song** sau khi Lead chốt (lưu ý `WS-1` nên đi đầu hoặc chốt token trong `app-ui.css` trước để các nhóm khác kế thừa):

| Đợt | Nhóm việc | Mục bao gồm | Ranh giới file chính | Ưu tiên |
| --- | --- | --- | --- | --- |
| **Đợt 1 (Nền tảng)** | `WS-1` Token, Font & Surface + `WS-7` Motion + `WS-8` Preload | `UX-01`, `UX-02`, `UX-04`, `UX-05`, `UX-25`, `UX-27` | `app/layout.tsx`, `app/fonts.css`, `app/theme-tokens.css`, `app/(app)/app-ui.css` | **P1/P2** |
| **Đợt 2A (Shell & Public/Auth)** | `WS-2` App Shell + `WS-6` Mobile Touch + `WS-4` Auth copy | `UX-07`, `UX-08`, `UX-15`, `UX-20` (shell/public/auth), `UX-22` (auth), `UX-23` | `components/app-shell.tsx`, `components/ui/site-navigation.tsx`, `components/auth-shell.tsx`, `app/globals.css`, `app/(auth)/auth.css` | **P1/P2** |
| **Đợt 2B (Home & Guest)** | `WS-3` Guest Lock + `WS-5` Home Contrast + `WS-4` Home copy | `UX-01` (home), `UX-03` (home), `UX-11` (home), `UX-13`, `UX-20` (home), `UX-21` (home) | `app/(app)/app/page.tsx`, `app/(app)/app/home.css`, `components/guest-area.tsx`, `components/guest-area.css` | **P1/P2** |
| **Đợt 2C (Từ điển & Bộ sưu tập)** | `WS-6` Hub Mobile Tabs + `WS-5` Contrast + `WS-3` Skeleton | `UX-01` (hub), `UX-03` (browse), `UX-09` (tabs), `UX-11` (collections), `UX-14` (dict), `UX-19`, `UX-20` (lib), `UX-26` | `app/(app)/app/tu-dien/*` | **P1/P2** |
| **Đợt 2D (Hội thoại, Giao tiếp, Hồ sơ, Thông báo, Quản trị)** | `WS-2/3/4/5/6/8` từng phân hệ còn lại | `UX-03` (profile), `UX-06`, `UX-09` (profile/notif), `UX-11` (admin), `UX-12`, `UX-14`, `UX-15`, `UX-16`, `UX-17`, `UX-18`, `UX-20`, `UX-21`, `UX-22` (notif), `UX-24`, `UX-28` | `app/(app)/app/hoi-thoai/*`, `app/(app)/app/giao-tiep/*`, `app/(app)/app/ho-so/*`, `app/(app)/app/thong-bao/*`, `app/(app)/app/quan-tri/*` | **P1/P2/P3** |

### Kiểm chứng bắt buộc cho mỗi đợt triển khai (Pha 2)
1. `apps/website`: `npm run typecheck`, `npm run lint` (0 cảnh báo), `npm test`.
2. Chụp ảnh trước/sau trên cả 4 tổ hợp (`desktop-light`, `desktop-dark`, `mobile-light`, `mobile-dark`) với kiểm tra tự động: `overflowPx === 0`, `contrastFailures === 0`, `h1Count === 1`, `smallTargets === 0` (`>= 44px` trên mobile), `runningAnimations === 0` khi bật `prefers-reduced-motion: reduce`.

## Hiệu năng sau UX

### Thời gian đến byte đầu khi Next khởi động nguội

Đo trên bản Next.js production Webpack cô lập của `fa5066b`. Với mỗi route, khởi động lại Next 3 lần cho mỗi lối vào và gửi GET đầu tiên sau khi Next `/health` và Express `/health/ready` đã đạt. Cột đã ấm đo GET kế tiếp trong cùng tiến trình. MongoDB dùng dữ liệu thử cục bộ.

| Route | Trực tiếp, nguội (ms) | Qua proxy, nguội (ms) | Qua proxy, đã ấm (ms) |
| --- | ---: | ---: | ---: |
| `/app` | 399 | 457 | 48 |
| `/app/tu-dien` | 424 | 432 | 53 |
| `/tu-dien/<id>` | 490 | 615 | 86 |
| `/dang-nhap` | 407 | 432 | 55 |
| `/app/tu-dien/kham-pha` | 449 | 448 | 47 |

Số liệu là trung vị. Cả 30 GET lạnh trả 200, lần chậm nhất qua proxy mất 746 ms. Hai lần 503 trong suite `library` trước đó xảy ra ở 2.098 và 2.115 ms sau khi Next đã qua `/health`, khớp hạn chờ header 2 giây khi route chưa từng render. Bản đo hiện tại không tái hiện 503.

Express production gửi GET ẩn danh cho `/app`, `/app/tu-dien`, `/app/tu-dien/kham-pha` và `/dang-nhap` tới địa chỉ Next loopback đã kiểm tra trong cấu hình trước khi mở cổng. Bước này dùng chung ngân sách 5 giây và báo cảnh báo nếu thất bại để API vẫn khởi động. Giữ hạn chờ proxy 2 giây. Chi tiết từ điển công khai cần API đang hoạt động nên nằm ngoài đợt làm ấm trước khi mở cổng.

Kiểm tra với Next production mới khởi động và API chưa lắng nghe cho kết quả làm ấm 637 ms. Sau khi mở Express, cả bốn GET qua proxy trả 200 với TTFB 38–61 ms.

### Lighthouse mobile

Lighthouse 13.6.0, mobile với throttling mô phỏng của PERF-2, 3 lượt mỗi route sau khi làm ấm Next và xóa cache trình duyệt mỗi lượt. Từ điển công khai dùng API loopback ở chế độ chỉ đọc như PERF-2. Các trang `/app/*` dùng tài khoản thử và MongoDB dùng riêng. Cả 15 lượt kết thúc đúng URL, không có lỗi runtime.

| Route | PERF-2 | Ba lượt sau UX | Trung vị sau UX | Chênh lệch | LCP (ms) | TBT (ms) |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| `/dang-nhap` | 87 | 80 / 79 / 83 | 80 | −7 | 947 | 863 |
| `/tu-dien` | 72 | 73 / 75 / 75 | 75 | +3 | 3.821 | 536 |
| `/app` | 56 | 59 / 58 / 63 | 59 | +3 | 4.635 | 1.223 |
| `/app/tu-dien` | 64 | 62 / 64 / 62 | 62 | −2 | 4.084 | 1.284 |
| `/app/ho-so` | 78 | 75 / 76 / 77 | 76 | −2 | 1.107 | 1.170 |

LCP và TBT là trung vị của ba lượt sau UX. Bản production Turbopack cô lập lỗi `useContext` khi prerender `/_global-error`, nên lần này build `fa5066b` bằng Webpack. PERF-2 dùng Turbopack cho cột đối chiếu, vì vậy chênh lệch gồm cả ảnh hưởng của bundler và tải máy. Cả năm trang còn dưới mục tiêu 90 điểm. Báo cáo JSON của lượt đo nằm trong `%TEMP%\signvoice-perf-ux-fa5066b`.

## Hiệu năng sau PERF-3

Lighthouse 13.6.0 mobile, throttling mô phỏng mặc định. Bản production Turbopack cô lập, Express + proxy + MongoDB thử cục bộ, 36 mục từ dùng ảnh thật. "Trước" là `3400c57`, "sau" là bản PERF-3, đo xen kẽ trong cùng đợt, 3 lượt mỗi trang, trung vị. `benchmarkIndex` 1.184–1.328 ở cả hai bản. Số "trước" cao hơn bảng "sau UX" vì máy ít tải hơn và dữ liệu thử khác, nên chỉ so hai cột trong bảng này.

| Trang | Điểm trước (3 lượt) | Điểm sau (3 lượt) | LCP trước → sau (ms) | TBT trước → sau (ms) | JS trước → sau (KB) | A11y sau |
| --- | --- | --- | --- | --- | --- | ---: |
| `/dang-nhap` | 94/93/94 → **94** | 98/97/97 → **97** | 924 → 926 | 299 → 182 | 159 → 159 | 100 |
| `/tu-dien` | 86/89/90 → **89** | 90/91/91 → **91** | 2.785 → 2.791 | 307 → 263 | 148 → 148 | 100 |
| `/app` | 67/68/70 → **68** | 98/98/98 → **98** | 4.400 → 1.079 | 655 → 141 | 227 → 191 | 100 |
| `/app/giao-tiep` | 80/79/79 → **79** | 95/95/95 → **95** | 3.344 → 1.074 | 519 → 265 | 222 → 186 | 100 |
| `/app/hoi-thoai` | 72/71/71 → **71** | 94/93/95 → **94** | 3.948 → 1.076 | 648 → 276 | 228 → 191 | 100 |
| `/app/tu-dien` | 77/79/77 → **77** | 98/96/98 → **98** | 3.642 → 923 | 535 → 175 | 229 → 194 | 100 |
| `/app/ho-so` | 83/83/84 → **83** | 94/94/94 → **94** | 1.077 → 1.074 | 660 → 281 | 237 → 202 | 100 |

LCP của trang `/app` giảm mạnh vì phần chữ lớn nhất nay là lời giới thiệu tĩnh có trong lần vẽ đầu, không phải vì dữ liệu đến sớm chừng đó. Thời gian thật tới khi thấy khung và dữ liệu, đo với mạng 150 ms/1,6 Mbps và CPU chậm 4 lần (5 lượt, trung vị, ms):

| Trang | Khung ứng dụng trước → sau | Dữ liệu trước → sau |
| --- | --- | --- |
| `/app` | 4.456 → 3.832 | 5.076 → 4.406 |
| `/app/giao-tiep` | 4.350 → 3.678 | 4.350 → 3.678 |
| `/app/hoi-thoai` | 4.441 → 3.734 | 4.869 → 4.059 |
| `/app/tu-dien` | 4.462 → 3.803 | 4.954 → 4.037 |
| `/app/ho-so` | 4.546 → 3.901 | 5.005 → 4.240 |

Trong phép đo này FCP của `/app/*` tăng 30–170 ms (ví dụ `/app/tu-dien` 940 → 1.108), vì khung chờ có thêm chữ. FCP của Lighthouse không đổi.

### Thay đổi

- `Intl.DateTimeFormat("vi-VN")` được tạo khi dùng lần đầu. Trước đó `lib/guest.ts` tạo ở cấp module, tốn khoảng 39 ms thật trên `/dang-nhap` và mọi trang `/app`.
- Radix dropdown + tailwind-merge (menu tài khoản) và Sonner tải khi cần, hoặc sau 3 giây khi máy rảnh. Shell và `Button` dùng `clsx`. So computed style 731 nút/liên kết trên 20 trang × 2 khung: chỉ khác 2 nút trang chủ, rộng thêm 7 px do mũi tên thành icon.
- Khung ứng dụng render trong `startTransition`, nên chia thành lát ngắn thay vì một tác vụ dài.
- Khung chờ phiên có lời giới thiệu tĩnh cùng chữ và cỡ chữ với trang thật. `/app/hoi-thoai` và `/app/ho-so` không có lời giới thiệu nên dùng câu chung.
- Sau khi refresh, các GET đầu của `/app`, `/app/tu-dien`, `/app/hoi-thoai`, `/app/ho-so` chạy song song với `/auth/me`. Kết quả nằm trong bộ nhớ của phiên, chỉ giao ra khi `/me` đạt, bị hủy khi `/me` lỗi, đăng xuất hoặc đóng phiên, và dùng một lần trong 10 giây. Khách không gửi đọc sớm.
- Mũi tên `↗ → ← ↓` thành SVG. Font web không có các ký tự này và việc tra font hệ thống tốn khoảng 40 ms layout trên `/tu-dien`.
- Weight 800 trong `/app` thành 700. Trước đây lần tải đầu thường hiện Arial vì file 800 tới muộn (`font-display: optional`); nay dùng file 600 đã preload và bớt một lượt tải 29 KB.
- Mục E không sửa: static có `immutable`, HTML/JS/CSS và JSON GET lớn đã gzip, proxy tới Next dùng keep-alive mặc định của Node.

### Còn lại

- `/tu-dien` quanh 90 vì LCP là ảnh thẻ đầu. Ảnh tới sớm (khoảng 200 ms khi không throttle) nhưng khung hình đầu phải chờ raster bóng đổ, gradient và bo góc bằng phần mềm của Chrome headless (bỏ hết bóng đổ giảm khoảng 190 ms FCP). Không bỏ thiết kế để đổi điểm.
- Phần JS nền Next/React còn khoảng 117 KB và một tác vụ 65–75 ms khi khởi động. Không sửa được nếu không đổi framework.
- Phần lớn thời gian chờ còn lại của `/app` là tải JS, rồi `refresh` (khoảng 480 ms) và `/me` (khoảng 310 ms) ngay cả khi không throttle. Muốn nhanh hơn phải tối ưu hai API này ở backend.
- `GET /dictionary/popular?limit=6` trả khoảng 128 KB (76 KB gzip) trong dữ liệu thử dù trang chủ chỉ dùng id, từ và ảnh. Cần task API riêng.
- CLS 0,023–0,028 ở `/app`, `/app/hoi-thoai`, `/app/ho-so` khi dữ liệu thay khung chờ (không đổi, dưới ngưỡng 0,1).
