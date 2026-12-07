"use client";

import { Award, Check, Copy, Flame, Sparkles } from "lucide-react";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { AvatarWithFrame } from "../../../../components/avatar-with-frame";
import { Button } from "../../../../components/ui-app/button";
import { record } from "../../../../lib/auth-session";
import { useLearningPage } from "../tu-dien/use-learning-page";
import {
	ACHIEVEMENT_TABS,
	decodeExtendedRewards,
	extractInitials,
	formatEarnedDate,
	isEquipableKind,
	pickInitialAchievementTab,
	TIER_META,
	type AchievementTabKey,
	type ExtendedEarnedReward,
} from "./profile-rewards-helpers";
import {
	RewardVisual,
	TierChip,
	useEquippedCosmetics,
} from "./reward-visuals";
import "./profile-rewards.css";

function VoucherStripItem({ grant }: { grant: ExtendedEarnedReward }) {
	const { request } = useAppAccount();
	const [code, setCode] = useState("");
	const [status, setStatus] = useState("");
	const [busy, setBusy] = useState(false);

	async function reveal() {
		setBusy(true);
		setStatus("");
		try {
			const result = await request(
				`/api/v1/rewards/${grant.id}/reveal`,
				(value) => {
					const raw = record(value)?.code;
					return typeof raw === "string" ? raw : undefined;
				},
				{ method: "POST", body: {} },
			);
			setCode(result);
		} catch {
			setStatus("Chưa mở được mã. Hãy thử lại.");
		} finally {
			setBusy(false);
		}
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(code);
			setStatus("Đã sao chép.");
		} catch {
			setStatus("Chọn mã để sao chép thủ công.");
		}
	}

	const earnedDate = formatEarnedDate(grant.grantedAt);
	return (
		<li className="a2-voucher-card">
			<div className="a2-voucher-card__meta">
				<strong>{grant.name}</strong>
				{grant.description && <p>{grant.description}</p>}
				{earnedDate && <small>Đạt ngày {earnedDate}</small>}
			</div>
			<div className="a2-voucher-card__actions">
				{code ? (
					<>
						<code>{code}</code>
						<Button
							type="button"
							variant="outline"
							aria-label={`Sao chép mã ${grant.name}`}
							onClick={() => void copy()}
						>
							<Copy size={16} aria-hidden="true" />
							Sao chép
						</Button>
					</>
				) : (
					<Button
						type="button"
						variant="outline"
						disabled={busy}
						onClick={() => void reveal()}
					>
						{busy ? "Đang mở…" : "Xem mã ưu đãi"}
					</Button>
				)}
				{status && <p role="status">{status}</p>}
			</div>
		</li>
	);
}

const emptyCopyByTab: Record<AchievementTabKey, string> = {
	BADGE:
		"Bạn chưa có huy hiệu nào. Học đều mỗi ngày để mở khóa huy hiệu đầu tiên.",
	TITLE:
		"Bạn chưa có danh hiệu nào. Hoàn thành các mốc học tập để nhận danh hiệu hiển thị trên hồ sơ.",
	AVATAR_FRAME:
		"Bạn chưa có khung avatar nào. Duy trì chuỗi ngày học để mở khóa khung trang trí.",
	AVATAR_PICTURE:
		"Bạn chưa có ảnh đại diện phần thưởng nào. Tiếp tục học để sưu tầm người bạn đồng hành.",
};

function AchievementsContent() {
	const { request, displayName } = useAppAccount();
	const page = useLearningPage("/api/v1/rewards", decodeExtendedRewards);
	const cosmetics = useEquippedCosmetics();
	const tabBaseId = useId();
	const [activeTab, setActiveTab] = useState<AchievementTabKey>("BADGE");
	const userSelectedTab = useRef(false);
	const [equippingId, setEquippingId] = useState<string | null>(null);
	const [statusMessage, setStatusMessage] = useState("");
	const [errorMessage, setErrorMessage] = useState("");

	const data = page.data;
	useEffect(() => {
		if (!data || userSelectedTab.current) return;
		setActiveTab(pickInitialAchievementTab(data.grants));
	}, [data]);

	if (page.failed) {
		return (
			<section className="a2-rewards-shell" aria-label="Phần thưởng">
				<div className="a2-rewards-state" role="alert">
					<p>Chưa tải được phần thưởng.</p>
					<Button type="button" onClick={page.reload}>
						Thử lại
					</Button>
				</div>
			</section>
		);
	}
	if (!data) {
		return (
			<section className="a2-rewards-shell" aria-label="Phần thưởng">
				<p role="status" className="a2-rewards-loading">
					Đang tải phần thưởng…
				</p>
			</section>
		);
	}
	if (!data.enabled) {
		return (
			<section className="a2-rewards-shell" aria-label="Phần thưởng">
				<p>Phần thưởng đang tạm tắt.</p>
			</section>
		);
	}

	const userInitial = extractInitials(displayName, 1);
	const grants = data.grants;
	const voucherGrants = grants.filter((grant) => grant.kind === "VOUCHER_CODE");
	const activeTabGrants = grants.filter((grant) => grant.kind === activeTab);

	const streakCatalog = data.catalog.filter(
		(item) => item.condition === "STREAK_DAYS" || !item.condition,
	);
	const thresholds = Array.from(
		new Set(streakCatalog.map((item) => item.threshold)),
	).sort((a, b) => a - b);

	const nextRemaining = data.next
		? Math.max(0, data.next.threshold - data.streakDays)
		: 0;
	const nextRatio = data.next
		? Math.min(1, data.streakDays / data.next.threshold)
		: 0;

	async function toggleEquip(grant: ExtendedEarnedReward) {
		setEquippingId(grant.id);
		setStatusMessage("");
		setErrorMessage("");
		try {
			const nextEquipped = !grant.equipped;
			await request(`/api/v1/rewards/${grant.id}/equip`, record, {
				method: "POST",
				body: { equipped: nextEquipped },
			});
			page.reload();
			window.dispatchEvent(new Event("signvoice:rewards-equipped"));
			setStatusMessage(
				nextEquipped
					? `Đang dùng "${grant.name}" trên hồ sơ.`
					: `Đã tháo "${grant.name}".`,
			);
		} catch {
			setErrorMessage("Chưa cập nhật được trang bị. Hãy thử lại.");
		} finally {
			setEquippingId(null);
		}
	}

	return (
		<div className="a2-rewards-shell" data-testid="achievements-rewards-view">
			{/* Compact overview header with equipped preview */}
			<header className="a2-rewards-summary">
				<div className="a2-rewards-summary__identity">
					<AvatarWithFrame
						avatarKey={cosmetics.picture?.avatarKey}
						initial={userInitial}
						name={displayName || "Người học"}
						frameStyle={cosmetics.frame?.frameStyle}
						size={58}
						decorative
					/>
					<div className="a2-rewards-summary__text">
						<div className="a2-rewards-summary__stats">
							<span className="a2-stat-pill">
								<Flame size={15} aria-hidden="true" />
								Chuỗi {data.streakDays} ngày
							</span>
							<span className="a2-stat-pill">
								<Award size={15} aria-hidden="true" />
								{grants.length} thành tựu
							</span>
						</div>
						{cosmetics.title?.name && (
							<p className="a2-rewards-summary__title">
								<Sparkles size={13} aria-hidden="true" />
								Danh hiệu: <strong>{cosmetics.title.name}</strong>
							</p>
						)}
					</div>
				</div>
			</header>

			{statusMessage && (
				<p role="status" className="a2-rewards-banner is-success">
					{statusMessage}
				</p>
			)}
			{errorMessage && (
				<p role="alert" className="a2-rewards-banner is-error">
					{errorMessage}
				</p>
			)}

			{/* Top dedicated section: Thành tựu của bạn */}
			<section
				className="a2-achievements"
				aria-labelledby="a2-achievements-heading"
				data-testid="achievements-section"
			>
				<div className="a2-section-head">
					<div>
						<h3 id="a2-achievements-heading">Thành tựu của bạn</h3>
						<p>
							Các phần thưởng đã mở khóa. Bạn có thể trang bị danh hiệu, khung
							và ảnh đại diện trực tiếp tại đây.
						</p>
					</div>
					<span className="a2-count-badge">{grants.length} đã nhận</span>
				</div>

				<div
					className="a2-tabs"
					role="tablist"
					aria-label="Phân loại thành tựu"
				>
					{ACHIEVEMENT_TABS.map((tab) => {
						const count = grants.filter((g) => g.kind === tab.key).length;
						const selected = activeTab === tab.key;
						return (
							<button
								key={tab.key}
								id={`${tabBaseId}-tab-${tab.key}`}
								type="button"
								role="tab"
								aria-selected={selected}
								aria-controls={`${tabBaseId}-panel-${tab.key}`}
								className="a2-tab"
								onClick={() => {
									userSelectedTab.current = true;
									setActiveTab(tab.key);
								}}
							>
								<span>{tab.label}</span>
								<span className="a2-tab__count">{count}</span>
							</button>
						);
					})}
				</div>

				<div
					id={`${tabBaseId}-panel-${activeTab}`}
					role="tabpanel"
					aria-labelledby={`${tabBaseId}-tab-${activeTab}`}
					className="a2-tab-panel"
				>
					{activeTabGrants.length > 0 ? (
						<ul className="a2-achievement-grid">
							{activeTabGrants.map((grant) => {
								const tierMeta = TIER_META[grant.tier];
								const earnedDate = formatEarnedDate(grant.grantedAt);
								const equipable = isEquipableKind(grant.kind);
								const isBusy = equippingId === grant.id;
								return (
									<li
										key={grant.id}
										className="a2-achievement-card"
										data-tier={grant.tier}
										data-equipped={grant.equipped ? "true" : "false"}
										style={
											{
												"--a2-tier-accent": tierMeta.accent,
												"--a2-tier-soft": tierMeta.softBg,
												"--a2-tier-border": tierMeta.border,
												"--a2-tier-glow": tierMeta.glow,
											} as CSSProperties
										}
									>
										<div className="a2-achievement-card__top">
											<RewardVisual
												kind={grant.kind}
												icon={grant.icon}
												frameStyle={grant.frameStyle}
												avatarKey={grant.avatarKey}
												name={grant.name}
												tier={grant.tier}
												size={68}
												userInitial={userInitial}
											/>
											<div className="a2-achievement-card__badges">
												<TierChip tier={grant.tier} />
												{grant.equipped && (
													<span className="a2-equipped-pill">
														<Check size={12} aria-hidden="true" />
														Đang dùng
													</span>
												)}
											</div>
										</div>
										<div className="a2-achievement-card__body">
											<strong className="a2-achievement-card__name">
												{grant.name}
											</strong>
											{(grant.message || grant.description) && (
												<p className="a2-achievement-card__desc">
													{grant.message || grant.description}
												</p>
											)}
											{earnedDate && (
												<small className="a2-achievement-card__date">
													Đạt ngày {earnedDate}
												</small>
											)}
										</div>
										{equipable && (
											<div className="a2-achievement-card__actions">
												<Button
													type="button"
													variant={grant.equipped ? "outline" : "default"}
													disabled={equippingId !== null}
													aria-pressed={grant.equipped}
													onClick={() => void toggleEquip(grant)}
												>
													{isBusy
														? "Đang lưu…"
														: grant.equipped
															? "Tháo"
															: "Dùng"}
												</Button>
											</div>
										)}
									</li>
								);
							})}
						</ul>
					) : (
						<p className="a2-empty-tab">{emptyCopyByTab[activeTab]}</p>
					)}
				</div>

				{voucherGrants.length > 0 && (
					<div className="a2-vouchers">
						<h4>Mã ưu đãi đã nhận</h4>
						<ul className="a2-voucher-list">
							{voucherGrants.map((grant) => (
								<VoucherStripItem key={grant.id} grant={grant} />
							))}
						</ul>
					</div>
				)}
			</section>

			{/* Bottom section: Compact Hành trình một năm */}
			<section
				className="a2-roadmap"
				aria-labelledby="a2-roadmap-heading"
				data-testid="yearly-roadmap-section"
			>
				<div className="a2-section-head">
					<div>
						<h3 id="a2-roadmap-heading">Hành trình một năm</h3>
						<p>
							Mỗi mốc chuỗi ngày mở thêm huy hiệu, danh hiệu, khung và ảnh đại
							diện.
						</p>
					</div>
				</div>

				{data.next && (
					<div className="a2-next-milestone" data-testid="next-milestone-card">
						<div
							className="a2-progress-ring"
							role="progressbar"
							aria-label={`Tiến độ ${data.next.name}`}
							aria-valuemin={0}
							aria-valuemax={data.next.threshold}
							aria-valuenow={Math.min(data.streakDays, data.next.threshold)}
						>
							<svg viewBox="0 0 48 48" aria-hidden="true">
								<circle cx="24" cy="24" r="20" />
								<circle
									cx="24"
									cy="24"
									r="20"
									pathLength="100"
									strokeDasharray={`${Math.round(nextRatio * 100)} 100`}
								/>
							</svg>
							<strong>{data.streakDays}</strong>
						</div>
						<div className="a2-next-milestone__info">
							<span className="a2-next-milestone__eyebrow">Mốc tiếp theo</span>
							<strong>{data.next.name}</strong>
							<p>
								Còn <strong>{nextRemaining} ngày</strong> (mục tiêu{" "}
								{data.next.threshold} ngày liên tiếp)
							</p>
							<div className="a2-next-milestone__bar" aria-hidden="true">
								<span style={{ width: `${Math.round(nextRatio * 100)}%` }} />
							</div>
						</div>
					</div>
				)}

				{thresholds.length > 0 && (
					<ol className="a2-roadmap-list">
						{thresholds.map((days) => {
							const items = streakCatalog.filter(
								(item) => item.threshold === days,
							);
							const earnedCount = items.filter((item) =>
								grants.some((grant) => grant.definitionId === item.id),
							).length;
							const isEarned = items.length > 0 && earnedCount === items.length;
							const isNext = items.some((item) => item.id === data.next?.id);
							return (
								<li
									key={days}
									className={`a2-milestone-row ${
										isEarned ? "is-earned" : isNext ? "is-next" : "is-locked"
									}`}
									aria-current={isNext ? "step" : undefined}
								>
									<div className="a2-milestone-row__head">
										<strong>
											{days === 365 ? "1 năm · 365 ngày" : `${days} ngày`}
										</strong>
										<span className="a2-milestone-row__status">
											{isEarned
												? "Đã đạt"
												: isNext
													? `Còn ${Math.max(0, days - data.streakDays)} ngày`
													: "Chưa mở khóa"}
										</span>
									</div>
									<div className="a2-milestone-row__items">
										{items.map((item) => (
											<span
												key={item.id}
												className="a2-milestone-pill"
												title={item.name}
											>
												<RewardVisual
													kind={item.kind}
													icon={item.icon}
													frameStyle={item.frameStyle}
													avatarKey={item.avatarKey}
													name={item.name}
													tier={item.tier}
													size={32}
													userInitial={userInitial}
												/>
												<span className="a2-milestone-pill__name">
													{item.name}
												</span>
											</span>
										))}
									</div>
								</li>
							);
						})}
					</ol>
				)}
			</section>
		</div>
	);
}

export function AchievementsPanel() {
	const account = useAppAccount();
	return account.isGuest ? (
		<p>Đăng nhập để nhận phần thưởng học tập.</p>
	) : (
		<AchievementsContent />
	);
}
