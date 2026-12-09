export type VideoPlaybackErrorKind =
	| "network"
	| "decode"
	| "unsupported"
	| "play_rejected";

export type VideoPlaybackError = {
	kind: VideoPlaybackErrorKind;
	message: string;
};

export type MediaErrorLike = {
	code?: number | null;
} | null | undefined;

export function classifyVideoMediaError(
	mediaError?: MediaErrorLike,
): VideoPlaybackError {
	switch (mediaError?.code) {
		case 2:
			return {
				kind: "network",
				message:
					"Không tải được video ký hiệu do lỗi kết nối mạng. Hãy kiểm tra mạng rồi bấm “Thử tải lại”.",
			};
		case 3:
			return {
				kind: "decode",
				message:
					"Không giải mã được video ký hiệu. Hãy bấm “Thử tải lại” hoặc thử trình duyệt khác.",
			};
		case 4:
			return {
				kind: "unsupported",
				message:
					"Không tải được nguồn video ký hiệu. Hãy kiểm tra kết nối rồi bấm “Thử tải lại”.",
			};
		default:
			return {
				kind: "network",
				message:
					"Không phát được video ký hiệu. Vui lòng kiểm tra kết nối rồi bấm “Thử tải lại”.",
			};
	}
}

export function classifyVideoPlayRejection(
	error: unknown,
	mediaError?: MediaErrorLike,
): VideoPlaybackError {
	if (
		mediaError?.code === 2 ||
		mediaError?.code === 3 ||
		mediaError?.code === 4
	) {
		return classifyVideoMediaError(mediaError);
	}
	const name =
		error && typeof error === "object" && "name" in error
			? String((error as { name?: unknown }).name ?? "")
			: "";
	if (name === "NotAllowedError") {
		return {
			kind: "play_rejected",
			message:
				"Trình duyệt tạm chặn phát video. Hãy bấm vào video hoặc bấm “Thử tải lại”.",
		};
	}
	return {
		kind: "play_rejected",
		message:
			"Không phát được video ký hiệu. Vui lòng kiểm tra kết nối rồi bấm “Thử tải lại”.",
	};
}

export async function reloadAndPlayVideo(
	video: HTMLVideoElement,
	options: {
		forceReload: boolean;
		rate?: number;
		loop?: boolean;
	},
): Promise<void> {
	const needsReload =
		options.forceReload || Boolean(video.error) || video.readyState === 0;
	if (needsReload && typeof video.load === "function") {
		video.load();
	}
	if (typeof options.rate === "number") {
		video.playbackRate = options.rate;
	}
	if (typeof options.loop === "boolean") {
		video.loop = options.loop;
	}
	try {
		video.currentTime = 0;
	} catch {
		// Some browsers reject seeking while readyState is 0; play() will start from 0 once loaded.
	}
	await video.play();
}
