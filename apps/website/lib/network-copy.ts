/** Shared copy for web learning/dictionary network error and empty states. */
export function webNetworkEmptyHint(offline: boolean): string {
  if (offline) {
    return "Bản web cần kết nối mạng để tải bài học và chấm ôn tập (chưa hỗ trợ học ngoại tuyến trên trình duyệt). Hãy kết nối lại mạng rồi bấm “Thử lại”.";
  }
  return "Bản web cần kết nối mạng để tải nội dung và đồng bộ tiến độ. Kiểm tra đường truyền rồi bấm “Thử lại”.";
}
