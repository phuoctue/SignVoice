"use client";
import { useEffect, useRef, useState } from "react";
import { useAppAccount } from "./app-session-guard";
import { decodeRewards, type EarnedReward } from "../lib/rewards";
import { record } from "../lib/auth-session";
import { Button } from "./ui-app/button";
import { AppLink } from "./app-link";
import { FramePreview } from "./reward-cosmetics";
import "./rewards.css";
export function RewardAchievements() {
	const { request, isGuest, id } = useAppAccount();
	const [queue, setQueue] = useState<EarnedReward[]>([]);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const shown = useRef(0);
	useEffect(() => {
		setQueue([]);
		if (!id || isGuest) return;
		const abort = new AbortController();
		let loading = false;
		shown.current = 0;
		async function load() {
			if (loading || document.hidden) return;
			loading = true;
			try {
				const data = await request("/api/v1/rewards", decodeRewards, {
					signal: abort.signal,
				});
				if (!abort.signal.aborted) setQueue(data.grants.filter((g) => !g.seen));
			} catch {
			} finally {
				loading = false;
			}
		}
		void load();
		const focus = () => void load();
		window.addEventListener("focus", focus);
		window.addEventListener("signvoice:notifications-read", focus);
		return () => {
			abort.abort();
			window.removeEventListener("focus", focus);
			window.removeEventListener("signvoice:notifications-read", focus);
		};
	}, [request, isGuest, id]);
	const grant = queue[0];
	if (!grant) return null;
	async function accept(equip = false) {
		setBusy(true);
		setError("");
		try {
			if (equip) {
				await request(`/api/v1/rewards/${grant.id}/equip`, record, {
					method: "POST",
					body: { equipped: true },
				});
				window.dispatchEvent(new Event("signvoice:rewards-equipped"));
			}
			await request(`/api/v1/rewards/${grant.id}/seen`, record, {
				method: "POST",
				body: {},
			});
			shown.current++;
			setQueue((q) => q.slice(1));
		} catch {
			setError("Chưa lưu được. Hãy thử lại.");
		} finally {
			setBusy(false);
		}
	}
	if (shown.current >= 3)
		return (
			<aside className="reward-popup" aria-live="polite">
				<p>Bạn còn {queue.length} phần thưởng mới.</p>
				<AppLink href="/app/phan-thuong" onClick={() => setQueue([])}>
					Xem tất cả
				</AppLink>
				<Button variant="ghost" onClick={() => setQueue([])}>
					Để sau
				</Button>
			</aside>
		);
	return (
		<aside
			className="reward-popup"
			aria-label="Phần thưởng mới"
			aria-live="polite"
		>
			<FramePreview
				avatarKey={grant.avatarKey}
				styleKey={grant.frameStyle}
				icon={grant.icon}
			/>
			<strong>Bạn nhận được phần thưởng mới</strong>
			<h3>{grant.name}</h3>
			<p>{grant.message || grant.description}</p>
			<div>
				<Button disabled={busy} onClick={() => void accept()}>
					Nhận
				</Button>
				{["TITLE", "AVATAR_FRAME", "AVATAR_PICTURE"].includes(grant.kind) && (
					<Button
						disabled={busy}
						variant="outline"
						onClick={() => void accept(true)}
					>
						Đeo ngay
					</Button>
				)}
				<AppLink href="/app/phan-thuong" onClick={() => void accept()}>
					Xem phần thưởng
				</AppLink>
			</div>
			{error && <p role="status">{error}</p>}
		</aside>
	);
}
