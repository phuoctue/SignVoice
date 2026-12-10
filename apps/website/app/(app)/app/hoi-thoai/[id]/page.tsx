"use client";

import { Copy, History as HistoryIcon, Trash2, Volume2 } from "lucide-react";
import { useParams } from "next/navigation";
import { useRouter } from "../../../../../lib/i18n/app-navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { ApiError } from "../../../../../lib/app-session";
import { notify } from "../../../../../lib/notify";
import { ModalDialog } from "../../tu-dien/library-controls";
import {
	type ConversationItem,
	decodeConversation,
	isConversationId,
} from "../conversation-data";
import "../hoi-thoai.css";

export default function ConversationDetailPage() {
	const params = useParams<{ id: string }>();
	const id = typeof params?.id === "string" ? params.id : "";
	const router = useRouter();
	const { request } = useAppAccount();

	const [item, setItem] = useState<ConversationItem | undefined>();
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState<"missing" | "failed">();
	const [busy, setBusy] = useState(false);
	const [speaking, setSpeaking] = useState(false);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const abortRef = useRef<AbortController | null>(null);

	const load = useCallback(async () => {
		if (!isConversationId(id)) {
			setLoading(false);
			setLoadError("missing");
			return;
		}
		abortRef.current?.abort();
		const controller = new AbortController();
		abortRef.current = controller;
		setLoading(true);
		setLoadError(undefined);
		try {
			const data = await request(
				`/api/v1/conversations/${id.toLowerCase()}`,
				(raw) => decodeConversation(raw),
				{ signal: controller.signal },
			);
			if (controller.signal.aborted) return;
			setItem(data);
		} catch (error) {
			if (controller.signal.aborted) return;
			setLoadError(error instanceof ApiError && error.status === 404 ? "missing" : "failed");
		} finally {
			if (!controller.signal.aborted) setLoading(false);
		}
	}, [id, request]);

	useEffect(() => {
		void load();
		return () => {
			abortRef.current?.abort();
			if (typeof window !== "undefined" && "speechSynthesis" in window) {
				window.speechSynthesis.cancel();
			}
		};
	}, [load]);

	function handleSpeak() {
		if (!item) return;
		if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
			notify.info("Trình duyệt hiện tại chưa hỗ trợ phát giọng nói tiếng Việt.");
			return;
		}
		if (speaking) {
			window.speechSynthesis.cancel();
			setSpeaking(false);
			return;
		}
		try {
			window.speechSynthesis.cancel();
			const utterance = new SpeechSynthesisUtterance(item.content);
			utterance.lang = "vi-VN";
			utterance.onend = () => setSpeaking(false);
			utterance.onerror = () => {
				setSpeaking(false);
				notify.error("Không phát được giọng nói. Kiểm tra âm lượng và giọng đọc trên thiết bị.");
			};
			setSpeaking(true);
			window.speechSynthesis.speak(utterance);
		} catch {
			setSpeaking(false);
			notify.error("Không phát được giọng nói.");
		}
	}

	async function handleCopy() {
		if (!item) return;
		try {
			await navigator.clipboard.writeText(item.content);
			notify.success("Đã sao chép hội thoại.");
		} catch {
			notify.error("Không sao chép được hội thoại.");
		}
	}

	async function handleToggleFavorite() {
		if (!item || busy) return;
		setBusy(true);
		try {
			const updated = await request(
				`/api/v1/conversations/${item.id}`,
				(raw) => decodeConversation(raw),
				{
					method: "PATCH",
					body: { favorite: !item.favorite },
				},
			);
			setItem(updated);
		} catch {
			notify.error("Không lưu được.");
		} finally {
			setBusy(false);
		}
	}

	async function handleDelete() {
		if (!item || busy) return;
		setBusy(true);
		try {
			await request(
				`/api/v1/conversations/${item.id}`,
				(raw) => (raw && typeof raw === "object" ? raw : undefined),
				{ method: "DELETE" },
			);
			setConfirmDelete(false);
			router.push("/app/hoi-thoai");
		} catch {
			setBusy(false);
			notify.error("Không xóa được.");
		}
	}

	return (
		<div className="conv-page conv-detail-wrap" data-testid="conversation-detail">
			<AppHeaderContent title="Chi tiết hội thoại" />

			{loading ? (
				<div
					className="lib-progress"
					role="progressbar"
					aria-label="Đang tải chi tiết hội thoại"
					data-testid="conversation-detail-loading"
				/>
			) : !item || loadError ? (
				<div className="lib-empty" role="status" data-testid={`conversation-detail-${loadError === "missing" ? "missing" : "error"}`}>
					<HistoryIcon size={56} aria-hidden="true" />
					<h2>{loadError === "missing" ? "Không tìm thấy hội thoại" : "Không tải được hội thoại"}</h2>
					<p>{loadError === "missing" ? "Bản ghi không tồn tại hoặc đã bị xóa." : "Vui lòng thử tải lại."}</p>
					<div className="conv-dialog-actions">
						{loadError !== "missing" && (
							<button
								type="button"
								className="conv-btn conv-btn-outline"
								onClick={() => void load()}
							>
								Thử lại
							</button>
						)}
						<AppLink href="/app/hoi-thoai" className="conv-btn conv-btn-primary">
							Quay lại danh sách
						</AppLink>
					</div>
				</div>
			) : (
				<article className="conv-detail-card">
					<span className="conv-badge">
						<MaterialIcon name={item.icon} className="size-4" />
						<span>{item.label}</span>
					</span>

					<h2 className="conv-detail-content" data-testid="conversation-detail-content">
						{item.content}
					</h2>

					<time
						className="conv-detail-time"
						dateTime={item.createdAt.toISOString()}
					>
						{item.relativeTime}
					</time>

					<div className="conv-detail-actions">
						<button
							type="button"
							className="conv-btn conv-btn-primary"
							onClick={handleSpeak}
						>
							<Volume2 size={18} aria-hidden="true" />
							<span>{speaking ? "Dừng đọc" : "Phát giọng nói"}</span>
						</button>
						<button
							type="button"
							className="conv-btn conv-btn-outline"
							onClick={() => void handleCopy()}
						>
							<Copy size={18} aria-hidden="true" />
							<span>Sao chép</span>
						</button>
						<button
							type="button"
							className="conv-btn conv-btn-secondary"
							disabled={busy}
							aria-pressed={item.favorite}
							onClick={() => void handleToggleFavorite()}
						>
							<MaterialIcon
								name={item.favorite ? "favorite" : "favorite_border"}
								className="size-[18px]"
							/>
							<span>{item.favorite ? "Bỏ yêu thích" : "Thêm yêu thích"}</span>
						</button>
					</div>

					<hr className="conv-divider" />

					<button
						type="button"
						className="conv-btn conv-btn-danger conv-delete-full"
						disabled={busy}
						data-testid="conversation-detail-delete"
						onClick={() => setConfirmDelete(true)}
					>
						<Trash2 size={18} aria-hidden="true" />
						<span>Xóa hội thoại</span>
					</button>
				</article>
			)}

			<ModalDialog
				open={confirmDelete}
				onClose={() => {
					if (!busy) setConfirmDelete(false);
				}}
				canClose={!busy}
				ariaLabel="Xóa hội thoại?"
				testId="conversation-detail-delete-dialog"
				panelClassName="conv-dialog"
			>
				<h2>Xóa hội thoại?</h2>
				<p>Bản ghi này sẽ được xóa trên máy chủ.</p>
				<div className="conv-dialog-actions">
					<button
						type="button"
						className="conv-btn conv-btn-outline"
						disabled={busy}
						onClick={() => setConfirmDelete(false)}
					>
						Hủy
					</button>
					<button
						type="button"
						className="conv-btn conv-btn-danger-solid"
						disabled={busy}
						onClick={() => void handleDelete()}
					>
						Xóa hội thoại
					</button>
				</div>
			</ModalDialog>
		</div>
	);
}
