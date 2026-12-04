import { mapCameraReasonToVi } from "../../../../../lib/camera-practice-api.ts";

const feedback: Record<string, string> = {
	NO_HANDS: "Chưa thấy tay trong khung - đưa tay vào vùng sáng rồi thực hiện ký hiệu.",
	NO_USABLE_HANDS: "Chưa thấy rõ bàn tay - đưa tay vào vùng sáng và tránh che khuất.",
	HAND_COVERAGE: "Mẫu cần tay chưa được nhận diện đủ - giữ các tay như mẫu trong khung suốt động tác.",
	HAND_GAP: "Tay rời khung hoặc bị che giữa động tác - giữ tay liên tục trong khung.",
	TOO_SHORT: "Chuyển động quá ngắn - làm đủ động tác; thử Tùy chỉnh thời gian dài hơn.",
	MISSING_PHASE: "Thiếu nhịp đầu hoặc cuối - xem lại mẫu và thử Tùy chỉnh thời gian dài hơn.",
	REVERSED_PHASE: "Hướng chuyển động ngược mẫu - xem lại mẫu chậm rồi làm đúng thứ tự.",
	FROZEN_INPUT: "Chưa thấy chuyển động rõ - thực hiện ký hiệu tự nhiên từ đầu đến cuối.",
	INSUFFICIENT_MOTION: "Chuyển động chưa đủ rõ - thực hiện đủ biên độ như mẫu.",
	POSE_COVERAGE: "Chưa thấy rõ vai và thân trên - lùi máy và tăng ánh sáng phía trước.",
	NO_USABLE_POSE: "Chưa thấy rõ vai và thân trên - lùi máy và tăng ánh sáng phía trước.",
	FACE_COVERAGE: "Mặt bị khuất - đặt máy ngang mắt, giữ mặt trong vùng sáng.",
	LOW_FPS: "Máy xử lý chậm - đóng bớt ứng dụng và bật tăng tốc đồ họa của trình duyệt.",
};

export function cameraQualityTips(reasons: string[]): string[] {
	return [...new Set(reasons.map(reason => feedback[reason] ?? mapCameraReasonToVi(reason)))].slice(0, 2);
}
