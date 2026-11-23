import { maxSignSequenceTextLength } from "../app/(app)/app/giao-tiep/sign-sequence-data.ts";

export type SpeechFailure = "denied" | "no-speech" | "no-mic" | "network" | "other";

// Browsers report permission failures under these two codes; "aborted" is our own stop.
export function speechFailure(code: string): SpeechFailure | undefined {
  if (code === "not-allowed" || code === "service-not-allowed") return "denied";
  if (code === "no-speech") return "no-speech";
  if (code === "audio-capture") return "no-mic";
  if (code === "network") return "network";
  if (code === "aborted") return undefined;
  return "other";
}

export const speechFailureMessages: Record<SpeechFailure, string> = {
  denied: "Chưa truy cập được microphone. Hãy bấm biểu tượng ổ khóa cạnh địa chỉ trang, mở Cài đặt trang web, chọn Microphone → Cho phép, rồi bấm Thử lại.",
  "no-speech": "Chưa nghe thấy giọng nói. Hãy nói gần microphone hơn rồi thử lại.",
  "no-mic": "Không tìm thấy microphone. Hãy kiểm tra thiết bị rồi thử lại, hoặc nhập văn bản ở khung bên dưới.",
  network: "Nhận dạng giọng nói cần kết nối Internet. Hãy kiểm tra mạng rồi thử lại.",
  other: "Không nhận dạng được giọng nói. Hãy thử lại hoặc nhập văn bản ở khung bên dưới.",
};

// Joins the text typed before listening with what was heard, capped at the sequence limit.
export function mergeSpeech(base: string, heard: string) {
  const prefix = base.trim() ? `${base.trimEnd()} ` : "";
  return `${prefix}${heard.trim()}`.slice(0, maxSignSequenceTextLength);
}
