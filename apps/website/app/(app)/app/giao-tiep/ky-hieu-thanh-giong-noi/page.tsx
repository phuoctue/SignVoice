"use client";

import { Shield, Smartphone, Video } from "lucide-react";
import { AppLink } from "../../../../../components/app-link";
import { AppHeaderContent } from "../../../../../components/app-shell";
import "../giao-tiep.css";

export default function SignToSpeechPage() {
	return (
		<div className="comm-perm-page" data-testid="sign-to-speech-page">
			<AppHeaderContent title="Ký hiệu thành giọng nói" />

			<div className="comm-perm-wrap">
				<div className="comm-orb comm-orb-blue" aria-hidden="true">
					<span className="comm-orb-ring comm-orb-ring-outer" />
					<span className="comm-orb-ring comm-orb-ring-mid" />
					<span className="comm-orb-core">
						<Video size={34} />
					</span>
				</div>

				<h2 className="comm-perm-title">Cho phép sử dụng camera</h2>
				<p className="comm-perm-desc">
					Bật camera để nhận diện ký hiệu. Khung hình được gửi tới dịch vụ AI đã
					chọn.
				</p>

				<div className="comm-perm-notice comm-perm-notice-blue">
					<Shield size={19} className="shrink-0" aria-hidden="true" />
					<span>
						Khi trình duyệt hỏi quyền truy cập, hãy chọn Cho phép. Bạn có thể
						thay đổi quyền bất cứ lúc nào.
					</span>
				</div>

				<section
					className="comm-upcoming-card comm-perm-upcoming"
					aria-label="Trạng thái nhận diện ký hiệu trên web"
					data-testid="communicate-camera-upcoming"
				>
					<div className="comm-upcoming-head">
						<span className="comm-badge comm-badge-pending">
							Sẽ có trên web
						</span>
					</div>
					<h3>Ký hiệu thành giọng nói (Camera)</h3>
					<p>
						Nhận diện ký hiệu tay qua camera theo thời gian thực đang trong giai
						đoạn thử nghiệm kỹ thuật trên trình duyệt (W8) và không tự động yêu
						cầu quyền camera.
					</p>
					<div className="comm-android-guide">
						<Smartphone size={18} className="shrink-0" aria-hidden="true" />
						<span>
							Hướng dẫn: Mở ứng dụng SignVoice trên Android và chọn{" "}
							<strong>Ký hiệu → Giọng nói</strong> để dùng camera nhận diện ký
							hiệu và phát thành lời nói.
						</span>
					</div>
				</section>

				<div className="comm-perm-actions">
					<AppLink href="/app/giao-tiep" className="comm-perm-later">
						Để sau
					</AppLink>
				</div>
			</div>
		</div>
	);
}
