"use client";
import { useAppLabel } from "../../../../lib/i18n/app-label";
import { useT } from "../../../../lib/i18n/client";


import { Sparkles, X } from "lucide-react";
import {
	useCallback,
	useContext,
	useEffect,
	useId,
	useRef,
	useState,
	type CSSProperties,
} from "react";
import { AccountContext } from "../../../../components/app-session-guard";
import { Button } from "../../../../components/ui-app/button";
import { ApiError } from "../../../../lib/app-session";
import { record } from "../../../../lib/auth-session";
import {
	decodeExtendedRewards,
	decodeUnseenRewards,
	extractInitials,
	extractUnseenFromExtendedRewards,
	isEquipableKind,
	KIND_LABELS,
	TIER_META,
	type UnseenRewardItem,
} from "./profile-rewards-helpers";
import { RewardVisual, TierChip } from "./reward-visuals";
import "./profile-rewards.css";

export function RewardCelebrationDialog({
	item,
	queueIndex = 0,
	queueTotal = 1,
	userInitial = "S",
	busy = false,
	error = "",
	onAcknowledge,
	onEquipNow,
	onDismissAll,
}: {
	item: UnseenRewardItem;
	queueIndex?: number;
	queueTotal?: number;
	userInitial?: string;
	busy?: boolean;
	error?: string;
	onAcknowledge: () => void;
	onEquipNow?: () => void;
	onDismissAll?: () => void;
}) {
  const t = useT("app");
  const label = useAppLabel();
	const titleId = useId();
	const descId = useId();
	const dialogRef = useRef<HTMLDivElement>(null);
	const tierMeta = TIER_META[item.tier];
	const kindLabel = label(KIND_LABELS[item.kind] ?? t("rewards"));
	const canEquip = isEquipableKind(item.kind) && Boolean(onEquipNow);

	useEffect(() => {
		dialogRef.current
			?.querySelector<HTMLButtonElement>('[data-celebration-primary="true"]')
			?.focus({ preventScroll: true });
	}, []);

	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape" && !busy) {
				event.preventDefault();
				onAcknowledge();
				return;
			}
			if (event.key === "Tab" && dialogRef.current) {
				const focusables = Array.from(
					dialogRef.current.querySelectorAll<HTMLElement>(
						'button:not(:disabled), [href], input:not(:disabled), [tabindex]:not([tabindex="-1"])',
					),
				);
				if (focusables.length === 0) return;
				const first = focusables[0];
				const last = focusables[focusables.length - 1];
				if (event.shiftKey && document.activeElement === first) {
					event.preventDefault();
					last.focus();
				} else if (!event.shiftKey && document.activeElement === last) {
					event.preventDefault();
					first.focus();
				}
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [busy, onAcknowledge]);

	return (
		<div
			className="a2-celebration-backdrop"
			data-testid="reward-celebration-backdrop"
		>
			<button
				type="button"
				className="a2-celebration-scrim"
				aria-label={t("closeAchievementNotification")}
				tabIndex={-1}
				disabled={busy}
				onClick={onAcknowledge}
			/>
			<div
				ref={dialogRef}
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				aria-describedby={descId}
				className="a2-celebration-dialog"
				data-tier={item.tier}
				data-testid="reward-celebration-dialog"
				style={
					{
						"--a2-tier-accent": tierMeta.accent,
						"--a2-tier-soft": tierMeta.softBg,
						"--a2-tier-border": tierMeta.border,
						"--a2-tier-glow": tierMeta.glow,
					} as CSSProperties
				}
			>
				<div className="a2-celebration-aura" aria-hidden="true" />
				<button
					type="button"
					className="a2-celebration-close"
					aria-label={t("closeAchievementNotification")}
					disabled={busy}
					onClick={onAcknowledge}
				>
					<X size={18} aria-hidden="true" />
				</button>

				<div className="a2-celebration-meta">
					<span className="a2-celebration-eyebrow">
						<Sparkles size={14} aria-hidden="true" />
						{t("celebrateANewAchievement")}
					</span>
					<div className="a2-celebration-chips">
						<TierChip tier={item.tier} />
						<span className="a2-celebration-kind">{kindLabel}</span>
						{queueTotal > 1 && (
							<span className="a2-celebration-counter">
								{queueIndex + 1}/{queueTotal}
							</span>
						)}
					</div>
				</div>

				<div className="a2-celebration-stage">
					<RewardVisual
						kind={item.kind}
						icon={item.icon}
						frameStyle={item.frameStyle}
						avatarKey={item.avatarKey}
						name={item.name}
						tier={item.tier}
						size={112}
						userInitial={userInitial}
					/>
				</div>

				<h3 id={titleId} className="a2-celebration-title">
					{item.name}
				</h3>
				<p id={descId} className="a2-celebration-message">
					{item.message}
				</p>

				{error && (
					<p role="alert" className="a2-celebration-error">
						{error}
					</p>
				)}

				<div className="a2-celebration-actions">
					<Button
						type="button"
						data-celebration-primary="true"
						disabled={busy}
						onClick={onAcknowledge}
					>
						{busy ? t("saving") : t("wonderful")}
					</Button>
					{canEquip && (
						<Button
							type="button"
							variant="outline"
							disabled={busy}
							onClick={onEquipNow}
						>
							{t("equipNow")}
						</Button>
					)}
				</div>
				{onDismissAll && queueTotal - queueIndex > 1 && (
					<button
						type="button"
						className="a2-celebration-skip-all"
						disabled={busy}
						onClick={onDismissAll}
					>
						{t("markAllAsSeen")}{queueTotal - queueIndex})
					</button>
				)}
			</div>
		</div>
	);
}

/**
 * Self-contained celebration host that polls `GET /api/v1/rewards/unseen`
 * (with graceful fallback to `GET /api/v1/rewards` if the unseen endpoint is not yet deployed),
 * queues multiple rewards, and marks each seen via `POST /api/v1/rewards/:id/seen`.
 *
 * Mounted on the Profile / Rewards page and exported so the Lead can mount it in the shared app layout.
 */
export function RewardCelebrationHost() {
  const t = useT("app");
	const account = useContext(AccountContext);
	const [queue, setQueue] = useState<UnseenRewardItem[]>([]);
	const [totalBatch, setTotalBatch] = useState(0);
	const [completedInBatch, setCompletedInBatch] = useState(0);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const dismissedIds = useRef<Set<string>>(new Set());

	const accountId = account?.id;
	const isGuest = account?.isGuest ?? true;
	const request = account?.request;
	const displayName = account?.displayName ?? "";

	const loadUnseen = useCallback(
		async (signal?: AbortSignal) => {
			if (!request || !accountId || isGuest) return;
			try {
				let items: UnseenRewardItem[] = [];
				try {
					items = await request(
						"/api/v1/rewards/unseen",
						decodeUnseenRewards,
						{ signal },
					);
				} catch (err) {
					if (signal?.aborted) return;
					if (err instanceof ApiError && err.status === 404) {
						const fallback = await request(
							"/api/v1/rewards",
							decodeExtendedRewards,
							{ signal },
						);
						items = extractUnseenFromExtendedRewards(fallback);
					} else {
						return;
					}
				}
				if (signal?.aborted) return;
				const fresh = items.filter((item) => !dismissedIds.current.has(item.id));
				if (fresh.length > 0) {
					setQueue((current) => {
						const existingIds = new Set(current.map((c) => c.id));
						const appended = fresh.filter((item) => !existingIds.has(item.id));
						if (appended.length === 0) return current;
						const next = [...current, ...appended];
						if (current.length === 0) {
							setTotalBatch(next.length);
							setCompletedInBatch(0);
						} else {
							setTotalBatch((prev) => prev + appended.length);
						}
						return next;
					});
				}
			} catch {
				// Silent on background check; learner experience stays uninterrupted.
			}
		},
		[accountId, isGuest, request],
	);

	useEffect(() => {
		dismissedIds.current.clear();
		setQueue([]);
		setTotalBatch(0);
		setCompletedInBatch(0);
		if (!accountId || isGuest) return;

		const abort = new AbortController();
		void loadUnseen(abort.signal);

		const onCheck = () => {
			if (!document.hidden) void loadUnseen(abort.signal);
		};
		window.addEventListener("signvoice:rewards-unseen-check", onCheck);
		window.addEventListener("focus", onCheck);
		return () => {
			abort.abort();
			window.removeEventListener("signvoice:rewards-unseen-check", onCheck);
			window.removeEventListener("focus", onCheck);
		};
	}, [accountId, isGuest, loadUnseen]);

	const current = queue[0];
	if (!account || isGuest || !current) return null;

	async function settle(equip: boolean) {
		if (!request || !current) return;
		setBusy(true);
		setError("");
		try {
			if (equip && isEquipableKind(current.kind)) {
				await request(`/api/v1/rewards/${current.id}/equip`, record, {
					method: "POST",
					body: { equipped: true },
				});
				window.dispatchEvent(new Event("signvoice:rewards-equipped"));
			}
			await request(`/api/v1/rewards/${current.id}/seen`, record, {
				method: "POST",
				body: {},
			});
			dismissedIds.current.add(current.id);
			setQueue((prev) => prev.slice(1));
			setCompletedInBatch((prev) => prev + 1);
		} catch {
			setError(t("unableToSaveRewardStatusPleaseTry"));
		} finally {
			setBusy(false);
		}
	}

	async function dismissAll() {
		if (!request || queue.length === 0) return;
		setBusy(true);
		setError("");
		try {
			try {
				await request("/api/v1/rewards/seen-all", record, {
					method: "POST",
					body: {},
				});
			} catch (err) {
				if (err instanceof ApiError && err.status === 404) {
					for (const entry of queue) {
						await request(`/api/v1/rewards/${entry.id}/seen`, record, {
							method: "POST",
							body: {},
						});
					}
				} else {
					throw err;
				}
			}
			for (const entry of queue) dismissedIds.current.add(entry.id);
			setQueue([]);
		} catch {
			setError(t("unableToSaveRewardStatusPleaseTry"));
		} finally {
			setBusy(false);
		}
	}

	return (
		<RewardCelebrationDialog
			key={current.id}
			item={current}
			queueIndex={completedInBatch}
			queueTotal={Math.max(totalBatch, queue.length + completedInBatch)}
			userInitial={extractInitials(displayName, 1)}
			busy={busy}
			error={error}
			onAcknowledge={() => void settle(false)}
			onEquipNow={
				isEquipableKind(current.kind) ? () => void settle(true) : undefined
			}
			onDismissAll={queue.length > 1 ? () => void dismissAll() : undefined}
		/>
	);
}
