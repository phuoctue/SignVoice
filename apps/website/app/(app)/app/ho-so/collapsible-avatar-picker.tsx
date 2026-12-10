"use client";
import { useAppLabel } from "../../../../lib/i18n/app-label";
import { useT } from "../../../../lib/i18n/client";


import { ChevronDown, Lock } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { AvatarWithFrame } from "../../../../components/avatar-with-frame";
import { Button } from "../../../../components/ui-app/button";
import { record } from "../../../../lib/auth-session";
import { useLearningPage } from "../tu-dien/use-learning-page";
import {
	decodeExtendedRewards,
	readAvatarPickerPreference,
	resolveInitialAvatarPickerOpen,
	resolveRewardTier,
	TIER_META,
	writeAvatarPickerPreference,
} from "./profile-rewards-helpers";
import { useEquippedCosmetics } from "./reward-visuals";
import "./profile-rewards.css";

export function CollapsibleAvatarPicker({
	userName = "",
	fallbackColor = "#245de9",
}: {
	userName?: string;
	fallbackColor?: string;
}) {
  const label = useAppLabel();
  const t = useT("app");
	const { request } = useAppAccount();
	const rewards = useLearningPage("/api/v1/rewards", decodeExtendedRewards);
	const cosmetics = useEquippedCosmetics();
	const panelId = useId();

	const storedRef = useRef<string | null | undefined>(undefined);
	if (storedRef.current === undefined) {
		storedRef.current = readAvatarPickerPreference();
	}
	const userToggledRef = useRef(storedRef.current !== null);

	const [open, setOpen] = useState<boolean>(() =>
		resolveInitialAvatarPickerOpen({
			stored: storedRef.current ?? null,
			hasSelectedAvatar: Boolean(cosmetics.picture?.avatarKey),
		}),
	);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	const catalogAvatars = (rewards.data?.catalog ?? []).filter(
		(item) => item.kind === "AVATAR_PICTURE",
	);
	const avatarGrants = (rewards.data?.grants ?? []).filter(
		(grant) => grant.kind === "AVATAR_PICTURE",
	);
	const equippedGrant = avatarGrants.find((grant) => grant.equipped);
	const activeAvatarKey =
		equippedGrant?.avatarKey || cosmetics.picture?.avatarKey || "";
	const hasSelectedAvatar = Boolean(activeAvatarKey);

	// Before the user manually toggles, collapse by default once we know they already picked one.
	useEffect(() => {
		if (userToggledRef.current || !rewards.data) return;
		setOpen(
			resolveInitialAvatarPickerOpen({
				stored: null,
				hasSelectedAvatar,
			}),
		);
	}, [rewards.data, hasSelectedAvatar]);

	const totalCount = catalogAvatars.length || 24;
	const earnedCount = catalogAvatars.length
		? catalogAvatars.filter((item) =>
				avatarGrants.some((grant) => grant.definitionId === item.id),
			).length
		: avatarGrants.length;

	function toggleOpen() {
		userToggledRef.current = true;
		setOpen((previous) => {
			const next = !previous;
			writeAvatarPickerPreference(next);
			return next;
		});
	}

	async function selectAvatar(key: string) {
		setBusy(true);
		setError("");
		try {
			await request("/api/v1/users/settings", record, {
				method: "PATCH",
				body: { avatarPicture: key },
			});
			rewards.reload();
			window.dispatchEvent(new Event("signvoice:rewards-equipped"));
		} catch {
			setError(t("unableToChangeYourAvatarPleaseTry"));
		} finally {
			setBusy(false);
		}
	}

	const selectedName =
		equippedGrant?.name ||
		cosmetics.picture?.name ||
		t("noCompanionSelected");

	return (
		<section
			className="a2-avatar-picker"
			aria-label={t("earnedAvatars")}
			data-testid="collapsible-avatar-picker"
		>
			<button
				type="button"
				className="a2-avatar-picker__toggle"
				aria-expanded={open}
				aria-controls={panelId}
				onClick={toggleOpen}
			>
				<AvatarWithFrame
					avatarKey={activeAvatarKey || undefined}
					name={selectedName || userName}
					frameStyle={cosmetics.frame?.frameStyle}
					size={46}
					backgroundColor={fallbackColor}
					decorative
				/>
				<span className="a2-avatar-picker__heading">
					<strong>{t("earnedAvatars")}</strong>
					<small>
						{open
							? t("chooseACompanionEarnedThroughYourLearning")
							: hasSelectedAvatar
								? t("equippedName", { name: selectedName })
								: t("chooseACompanionEarnedThroughYourLearning")}
					</small>
				</span>
				<span className="a2-avatar-picker__count">
					{t("earned")} {earnedCount}/{totalCount}
				</span>
				<ChevronDown
					size={18}
					className="a2-avatar-picker__chevron"
					aria-hidden="true"
				/>
			</button>

			{open && (
				<div id={panelId} className="a2-avatar-picker__body">
					{rewards.failed ? (
						<p role="status" className="a2-avatar-picker__status">
							{t("unableToLoadAvatars")}{" "}
							<Button type="button" variant="outline" onClick={rewards.reload}>
								{t("tryAgain")}
							</Button>
						</p>
					) : !rewards.data ? (
						<p role="status" className="a2-avatar-picker__status">
							{t("loadingAvatarCollection")}
						</p>
					) : (
						<>
							<div className="a2-avatar-grid">
								{catalogAvatars.map((item) => {
									const grant = avatarGrants.find(
										(g) => g.definitionId === item.id,
									);
									const locked = !grant;
									const selected = grant?.equipped === true;
									const requirement =
										item.condition === "STREAK_DAYS"
											? t("streakRequirement", { days: item.threshold })
											: item.requirement || t("completeALearningAchievement");
									const tier = resolveRewardTier({
										tier: item.tier,
										avatarKey: item.avatarKey,
										threshold: item.threshold,
									});
									const tierMeta = TIER_META[tier];
									return (
										<button
											key={item.id}
											type="button"
											className="a2-avatar-card"
											disabled={locked || busy}
											data-locked={locked ? "true" : "false"}
											data-tier={tier}
											aria-pressed={selected}
											aria-label={`${item.name} · ${label(tierMeta.label)} · ${
												locked ? requirement : selected ? t("equipped") : t("earned")
											}`}
											title={`${item.name} · ${
												locked ? t("unlockRequirement", { requirement: requirement }) : t("earned")
											}`}
											onClick={() => void selectAvatar(item.avatarKey || "")}
										>
											<span className="a2-avatar-card__media">
												<AvatarWithFrame
													avatarKey={item.avatarKey}
													name={item.name}
													size={46}
													decorative
												/>
												{locked && (
													<span
														className="a2-avatar-card__lock"
														aria-hidden="true"
													>
														<Lock size={11} strokeWidth={2.4} />
													</span>
												)}
											</span>
											<span className="a2-avatar-card__name">{item.name}</span>
											<span
												className="a2-avatar-card__tier"
												data-tier={tier}
											>
												{label(tierMeta.label)}
											</span>
										</button>
									);
								})}
							</div>
							<div className="a2-avatar-picker__footer">
								<Button
									type="button"
									variant="outline"
									disabled={busy || !hasSelectedAvatar}
									onClick={() => void selectAvatar("")}
								>
									{t("useTheDefaultAvatarColor")}
								</Button>
								{error && (
									<p role="alert" className="a2-avatar-picker__error">
										{error}
									</p>
								)}
							</div>
						</>
					)}
				</div>
			)}
		</section>
	);
}
