/** Release every track, including streams that arrive after navigation/cancellation. */
export function releaseCamera(stream?: MediaStream | null, video?: HTMLVideoElement | null) {
	for (const track of stream?.getTracks() ?? []) track.stop();
	if (video) {
		video.pause();
		video.srcObject = null;
	}
}

export function cameraFailure(error: unknown): {
	phase: "denied" | "no_camera" | "camera_busy" | "unsupported" | "error";
	message: string;
} | undefined {
	const name = error instanceof Error ? error.name : "";
	switch (name) {
		case "NotAllowedError":
		case "PermissionDeniedError": {
			const policy = (globalThis.document as Document & {featurePolicy?: {allowsFeature(name: string): boolean}} | undefined)?.featurePolicy;
			return policy?.allowsFeature("camera") === false
				? {phase:"error",message:"Trang đang chặn camera bằng chính sách truy cập. Hãy tải lại trang bài học rồi thử lại; nếu vẫn lỗi, liên hệ hỗ trợ SignVoice."}
				: {phase:"denied",message:"Quyền camera đang bị chặn. Hãy cho phép camera trong cài đặt trang của trình duyệt và cài đặt thiết bị, rồi thử lại."};
		}
		case "NotReadableError":
		case "TrackStartError":
			return {phase:"camera_busy",message:"Camera đang được dùng bởi ứng dụng/tab khác hoặc thiết bị chưa sẵn sàng. Hãy đóng ứng dụng khác đang dùng camera (Zoom, Teams, Meet…), đợi một lát rồi thử lại."};
		case "NotFoundError":
		case "DevicesNotFoundError":
			return {phase:"no_camera",message:"Không tìm thấy camera. Hãy kết nối hoặc bật camera rồi thử lại."};
		case "OverconstrainedError":
		case "ConstraintNotSatisfiedError":
			return {phase:"error",message:"Camera không đáp ứng cấu hình hình ảnh đã yêu cầu. Đã thử cấu hình đơn giản hơn; hãy chọn camera khác hoặc kết nối lại rồi thử lại."};
		case "AbortError":
			return {phase:"error",message:"Thiết bị đã gián đoạn việc mở camera. Hãy đợi một lát rồi thử lại."};
		case "SecurityError":
			return {phase:"error",message:"Trình duyệt đã vô hiệu hóa camera vì chính sách bảo mật. Hãy mở trang bằng HTTPS và kiểm tra chính sách trình duyệt hoặc liên hệ quản trị viên."};
		case "InvalidStateError":
			return {phase:"error",message:"Trang chưa ở trạng thái hoạt động để mở camera. Hãy quay lại tab bài học hoặc tải lại trang rồi thử lại."};
		case "TypeError":
			return {phase:"unsupported",message:"Không thể yêu cầu camera trong trang này. Hãy mở SignVoice bằng HTTPS hoặc localhost trên trình duyệt hỗ trợ camera rồi thử lại."};
		default: return undefined;
	}
}

function cancelled() { return new DOMException("Camera attempt cancelled", "AbortError"); }

/** Drivers may take a moment to release a device; never retry a permission denial. */
export async function acquireCamera(
	getMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
	constraints: MediaStreamConstraints,
	signal?: AbortSignal,
) {
	let retries = 0;
	let video = constraints.video;
	const selectedDevice = typeof video === "object" && !!video.deviceId;
	let relaxed = false;
	for (;;) {
		if (signal?.aborted) throw cancelled();
		try {
			const stream = await getMedia({...constraints, video});
			if (signal?.aborted) { releaseCamera(stream); throw cancelled(); }
			return stream;
		} catch (error) {
			if (signal?.aborted) throw cancelled();
			const name = error instanceof Error ? error.name : "";
			if ((name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError") && !selectedDevice) {
				if (!relaxed) {
					// Keep the preferred lens when relaxing dimensions/frame rate.
					video = typeof video === "object" && video.facingMode ? {facingMode: video.facingMode} : true;
					relaxed = true;
					continue;
				}
				if (video !== true) { video = true; continue; }
			}
			if ((name !== "NotReadableError" && name !== "TrackStartError") || retries === 2) throw error;
			await new Promise<void>((resolve, reject) => {
				const cancel = () => { clearTimeout(timer); reject(cancelled()); };
				const timer = setTimeout(() => { signal?.removeEventListener("abort", cancel); resolve(); }, 200 * ++retries);
				signal?.addEventListener("abort", cancel, {once:true});
			});
		}
	}
}
