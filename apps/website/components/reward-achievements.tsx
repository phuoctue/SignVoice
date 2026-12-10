"use client";
import { useT } from "../lib/i18n/client";
import { useEffect, useRef, useState } from "react";
import { useAppAccount } from "./app-session-guard";
import { decodeRewards, type EarnedReward } from "../lib/rewards";
import { record } from "../lib/auth-session";
import { Button } from "./ui-app/button";
import { AppLink } from "./app-link";
import { FramePreview } from "./reward-cosmetics";
import "./rewards.css";
export function RewardAchievements() {
  const c = useT("rewards");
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
			setError(c("unableToSavePleaseTryAgain"));
		} finally {
			setBusy(false);
		}
	}
	if (shown.current >= 3)
		return (
			<aside className="reward-popup" aria-live="polite">
				<p>{c("remainingRewards", { count: queue.length })}</p>
				<AppLink href="/app/phan-thuong" onClick={() => setQueue([])}>{c("viewAll")}</AppLink>
				<Button variant="ghost" onClick={() => setQueue([])}>{c("later")}</Button>
			</aside>
		);
	return (
		<aside
			className="reward-popup"
			aria-label={c("newReward")}
			aria-live="polite"
		>
			<FramePreview
				avatarKey={grant.avatarKey}
				styleKey={grant.frameStyle}
				icon={grant.icon}
			/>
			<strong>{c("youEarnedANewReward")}</strong>
			<h3>{grant.name}</h3>
			<p>{grant.message || grant.description}</p>
			<div>
				<Button disabled={busy} onClick={() => void accept()}>{c("claim")}</Button>
				{["TITLE", "AVATAR_FRAME", "AVATAR_PICTURE"].includes(grant.kind) && (
					<Button
						disabled={busy}
						variant="outline"
						onClick={() => void accept(true)}
					>{c("equipNow")}</Button>
				)}
				<AppLink href="/app/phan-thuong" onClick={() => void accept()}>{c("viewRewards")}</AppLink>
			</div>
			{error && <p role="status">{error}</p>}
		</aside>
	);
}
