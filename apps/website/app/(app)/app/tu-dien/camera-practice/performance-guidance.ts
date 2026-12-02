export const MODEL_LOAD_GUIDANCE_MS = 10_000;
export function cameraPerformanceGuidance(input: {
  fps?: number; reasons?: readonly string[]; cpuFallback?: boolean; modelLoadSlow?: boolean;
}): string | null {
  if (input.reasons?.includes("LOW_FPS") ||
    (typeof input.fps === "number" && Number.isFinite(input.fps) && input.fps > 0 && input.fps < 8)) {
    return "Thiết bị đang xử lý khung hình chậm. Lượt này chưa phản ánh chính xác động tác của bạn.";
  }
  if (input.cpuFallback) return "Thiết bị đang xử lý bằng CPU nên nhận diện có thể chậm hơn.";
  if (input.modelLoadSlow) return "Mô hình đang cần thêm thời gian để chuẩn bị. Bạn có thể chờ thêm hoặc thử lại.";
  return null;
}
