"use client";

import { AppLink } from "../../../../components/app-link";
import {
	MaterialIcon,
	type MaterialIconName,
} from "../../../../components/ui-app/material-icon";
import {
	signToSpeechPath,
	speechToSignPath,
} from "../../../../lib/app-routes";
import "./giao-tiep.css";

const hubCards: readonly {
	id: string;
	title: string;
	description: string;
	icon: MaterialIconName;
	href: string;
	testId: string;
}[] = [
	{
		id: "sign-to-speech",
		title: "Ký hiệu thành giọng nói",
		description: "Dùng camera nhận diện ký hiệu và chuyển thành lời nói.",
		icon: "back_hand_outlined",
		href: signToSpeechPath,
		testId: "communicate-card-sign-to-speech",
	},
	{
		id: "speech-to-sign",
		title: "Giọng nói thành ký hiệu",
		description: "Nói hoặc nhập văn bản để xem ký hiệu tương ứng.",
		icon: "mic_none",
		href: speechToSignPath,
		testId: "communicate-card-speech-to-sign",
	},
];

export default function CommunicateHubPage() {
	return (
		<div className="comm-page" data-testid="communicate-page">
			<div className="comm-intro">
				<h1>Bạn muốn giao tiếp theo cách nào?</h1>
				<p>
					Chọn công cụ phù hợp. Camera và microphone chỉ bật khi bạn cho phép.
				</p>
			</div>

			<div className="comm-hub-grid" data-testid="communicate-hub-grid">
				{hubCards.map((item) => (
					<AppLink
						key={item.id}
						href={item.href}
						className="comm-hub-card"
						data-testid={item.testId}
					>
						<MaterialIcon name={item.icon} className="comm-hub-icon size-9" />
						<h2>{item.title}</h2>
						<p>{item.description}</p>
						<span className="comm-hub-cta">
							<span>Bắt đầu</span>
							<MaterialIcon name="arrow_forward" className="size-[18px]" />
						</span>
					</AppLink>
				))}
			</div>
		</div>
	);
}
