"use client";
import { appErrorMessage } from "../../../../../lib/i18n/errors";


import { useLocale } from "next-intl";
import { useT } from "../../../../../lib/i18n/client";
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
  const c = useT("conversation");
  const locale = useLocale();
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
				(raw) => decodeConversation(raw, Date.now(), locale),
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
	}, [id, request, locale]);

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
			notify.info(c("thisBrowserDoesNotSupportVietnameseSpeechPlayback"));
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
				notify.error(c("unableToPlaySpeechCheckTheVolumeAndVoice"));
			};
			setSpeaking(true);
			window.speechSynthesis.speak(utterance);
		} catch {
			setSpeaking(false);
			notify.error(c("unableToPlaySpeech"));
		}
	}

	async function handleCopy() {
		if (!item) return;
		try {
			await navigator.clipboard.writeText(item.content);
			notify.success(c("conversationCopied"));
		} catch {
			notify.error(c("unableToCopyTheConversation"));
		}
	}

	async function handleToggleFavorite() {
		if (!item || busy) return;
		setBusy(true);
		try {
			const updated = await request(
				`/api/v1/conversations/${item.id}`,
				(raw) => decodeConversation(raw, Date.now(), locale),
				{
					method: "PATCH",
					body: { favorite: !item.favorite },
				},
			);
			setItem(updated);
		} catch (error) {
			notify.error(appErrorMessage(error, locale));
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
			notify.error(c("unableToDelete"));
		}
	}

	return (
		<div className="conv-page conv-detail-wrap" data-testid="conversation-detail">
			<AppHeaderContent title={c("conversationDetails")} />

			{loading ? (
				<div
					className="lib-progress"
					role="progressbar"
					aria-label={c("loadingConversationDetails")}
					data-testid="conversation-detail-loading"
				/>
			) : !item || loadError ? (
				<div className="lib-empty" role="status" data-testid={`conversation-detail-${loadError === "missing" ? "missing" : "error"}`}>
					<HistoryIcon size={56} aria-hidden="true" />
					<h2>{loadError === "missing" ? c("conversationNotFound") : c("unableToLoadTheConversation")}</h2>
					<p>{loadError === "missing" ? c("theRecordDoesNotExistOrHasBeenDeleted") : c("pleaseTryReloading")}</p>
					<div className="conv-dialog-actions">
						{loadError !== "missing" && (
							<button
								type="button"
								className="conv-btn conv-btn-outline"
								onClick={() => void load()}
							>{c("tryAgain")}</button>
						)}
						<AppLink href="/app/hoi-thoai" className="conv-btn conv-btn-primary">{c("backToList")}</AppLink>
					</div>
				</div>
			) : (
				<article className="conv-detail-card">
					<span className="conv-badge">
						<MaterialIcon name={item.icon} className="size-4" />
						<span>{item.label}</span>
					</span>

					<h2 lang="vi"
            className="conv-detail-content" data-testid="conversation-detail-content">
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
							<span>{speaking ? c("stopSpeech") : c("playSpeech")}</span>
						</button>
						<button
							type="button"
							className="conv-btn conv-btn-outline"
							onClick={() => void handleCopy()}
						>
							<Copy size={18} aria-hidden="true" />
							<span>{c("copy")}</span>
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
							<span>{item.favorite ? c("removeFavorite") : c("addFavorite")}</span>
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
						<span>{c("deleteConversation")}</span>
					</button>
				</article>
			)}

			<ModalDialog
				open={confirmDelete}
				onClose={() => {
					if (!busy) setConfirmDelete(false);
				}}
				canClose={!busy}
				ariaLabel={c("deleteConversation2")}
				testId="conversation-detail-delete-dialog"
				panelClassName="conv-dialog"
			>
				<h2>{c("deleteConversation2")}</h2>
				<p>{c("thisRecordWillBeDeletedFromTheServer")}</p>
				<div className="conv-dialog-actions">
					<button
						type="button"
						className="conv-btn conv-btn-outline"
						disabled={busy}
						onClick={() => setConfirmDelete(false)}
					>{c("cancel")}</button>
					<button
						type="button"
						className="conv-btn conv-btn-danger-solid"
						disabled={busy}
						onClick={() => void handleDelete()}
					>{c("deleteConversation")}</button>
				</div>
			</ModalDialog>
		</div>
	);
}
