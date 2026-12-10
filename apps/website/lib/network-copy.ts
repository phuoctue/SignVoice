/** Shared copy for web learning/dictionary network error and empty states. */
export function webNetworkEmptyHint(offline: boolean, locale: "vi" | "en" = "vi"): string {
  if (locale === "en") return offline
    ? "The web app needs a network connection to load lessons and grade reviews. Offline browser learning is not supported yet. Reconnect and select Try again."
    : "The web app needs a network connection to load content and sync progress. Check your connection and select Try again.";
  if (offline) {
    return "Bản web cần kết nối mạng để tải bài học và chấm ôn tập (chưa hỗ trợ học ngoại tuyến trên trình duyệt). Hãy kết nối lại mạng rồi bấm “Thử lại”.";
  }
  return "Bản web cần kết nối mạng để tải nội dung và đồng bộ tiến độ. Kiểm tra đường truyền rồi bấm “Thử lại”.";
}
