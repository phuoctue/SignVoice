"use client";

import { useAdminCopy } from "../../../../lib/i18n/admin-client";

import {
	Award,
	Check,
	ChevronDown,
	Eye,
	KeyRound,
	Search,
	Sparkles,
	Tag,
	Ticket,
	Upload,
	X,
} from "lucide-react";
import {
	type CSSProperties,
	type FormEvent,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import {
	decodeStudentSearch,
	formatRequirementText,
	isBadgeSvgIcon,
	isValidAvatarKey,
	isValidFrameStyle,
	localDateTimeInput,
	REWARD_AVATAR_KEYS,
	REWARD_BADGE_ICONS,
	REWARD_CRITERIA_OPTIONS,
	REWARD_FRAME_OPTIONS,
	REWARD_KINDS,
	REWARD_TIERS,
	type RewardDefinitionItem,
	type RewardKind,
	type RewardStudentItem,
	type RewardTier,
	renderCongratulationPreview,
	rewardKindLabel,
	rewardTierMeta,
} from "./rewards-admin-data";

function SafeSvgImage({
	src,
	alt = "",
	className,
	width,
	height,
	fallback,
}: {
	src: string;
	alt?: string;
	className?: string;
	width: number;
	height: number;
	fallback: React.ReactNode;
}) {
	const [failedSrc, setFailedSrc] = useState<string | null>(null);
	if (failedSrc === src) {
		return <>{fallback}</>;
	}
	return (
		// biome-ignore lint/performance/noImgElement: Local static SVG reward art served by the website app.
		<img
			src={src}
			alt={alt}
			width={width}
			height={height}
			className={className}
			loading="lazy"
			onError={() => setFailedSrc(src)}
		/>
	);
}

export function TierBadge({
	tier,
	label,
}: {
	tier?: RewardTier | string;
	label?: string;
}) {
	const { label: adminLabel } = useAdminCopy();
	const meta = rewardTierMeta(tier);
	return (
		<span className={`ra-tier-badge ra-tier-${meta.tone}`}>
			{label ?? adminLabel(meta.label)}
		</span>
	);
}

export function RewardVisual({
	kind,
	icon,
	frameStyle,
	avatarKey,
	tier,
	size = "md",
	sampleAvatar = "avatar-01",
}: {
	kind?: string;
	icon?: string;
	frameStyle?: string;
	avatarKey?: string;
	tier?: RewardTier | string;
	size?: "sm" | "md" | "lg";
	sampleAvatar?: string;
}) {
	const px = size === "sm" ? 38 : size === "lg" ? 72 : 56;
	const tierMeta = rewardTierMeta(tier);

	if (kind === "AVATAR_FRAME") {
		const styleKey = isValidFrameStyle(frameStyle) ? frameStyle : "bronze";
		const frameOption =
			REWARD_FRAME_OPTIONS.find((item) => item.key === styleKey) ??
			REWARD_FRAME_OPTIONS[0];
		const avatarSrc = `/avatars/${isValidAvatarKey(sampleAvatar) ? sampleAvatar : "avatar-01"}.svg`;
		const frameSrc = `/rewards/frames/${styleKey}.svg`;
		const innerSize = Math.round(px * 0.7);
		return (
			<span
				className={`ra-visual ra-visual-frame ra-visual-${size}`}
				style={
					{
						"--ra-visual-size": `${px}px`,
						"--ra-frame-grad": frameOption.gradient,
					} as CSSProperties
				}
				aria-hidden="true"
			>
				<span className="ra-frame-core">
					<SafeSvgImage
						src={avatarSrc}
						width={innerSize}
						height={innerSize}
						className="ra-frame-avatar-img"
						fallback={<span className="ra-avatar-initial">SV</span>}
					/>
				</span>
				<SafeSvgImage
					src={frameSrc}
					width={px}
					height={px}
					className="ra-frame-overlay-svg"
					fallback={<span className="ra-frame-ring-fallback" />}
				/>
			</span>
		);
	}

	if (kind === "AVATAR_PICTURE") {
		const safeAvatar = isValidAvatarKey(avatarKey) ? avatarKey : "avatar-01";
		return (
			<span
				className={`ra-visual ra-visual-avatar ra-visual-${size}`}
				style={{ "--ra-visual-size": `${px}px` } as CSSProperties}
				aria-hidden="true"
			>
				<SafeSvgImage
					src={`/avatars/${safeAvatar}.svg`}
					width={px}
					height={px}
					className="ra-avatar-img"
					fallback={<span className="ra-avatar-initial">AV</span>}
				/>
			</span>
		);
	}

	const badgeIcon = icon?.trim() ?? "";
	if (isBadgeSvgIcon(badgeIcon)) {
		return (
			<span
				className={`ra-visual ra-visual-badge ra-visual-${size} ra-visual-tone-${tierMeta.tone}`}
				style={{ "--ra-visual-size": `${px}px` } as CSSProperties}
				aria-hidden="true"
			>
				<SafeSvgImage
					src={`/rewards/badges/${badgeIcon}.svg`}
					width={px}
					height={px}
					className="ra-badge-svg"
					fallback={
						<span className="ra-badge-fallback">
							{kind === "TITLE" ? (
								<Tag size={Math.round(px * 0.42)} />
							) : kind === "VOUCHER_CODE" ? (
								<Ticket size={Math.round(px * 0.42)} />
							) : (
								<Award size={Math.round(px * 0.42)} />
							)}
						</span>
					}
				/>
			</span>
		);
	}

	const fallbackIcon =
		kind === "TITLE" ? (
			<Tag size={Math.round(px * 0.44)} />
		) : kind === "VOUCHER_CODE" ? (
			<Ticket size={Math.round(px * 0.44)} />
		) : (
			<Award size={Math.round(px * 0.44)} />
		);

	return (
		<span
			className={`ra-visual ra-visual-badge ra-visual-${size} ra-visual-tone-${tierMeta.tone}`}
			style={{ "--ra-visual-size": `${px}px` } as CSSProperties}
			aria-hidden="true"
		>
			{badgeIcon ? (
				<span className="ra-emoji-fallback">{badgeIcon}</span>
			) : (
				<span className="ra-badge-fallback">{fallbackIcon}</span>
			)}
		</span>
	);
}

export function StudentSearchCombobox({
	label = "Tìm học viên theo tên / email",
	placeholder = "Nhập ít nhất 2 ký tự tên hoặc email…",
	selectedStudent,
	onSelect,
	onResults,
}: {
	label?: string;
	placeholder?: string;
	selectedStudent?: RewardStudentItem | null;
	onSelect: (student: RewardStudentItem | null) => void;
	onResults?: (students: RewardStudentItem[]) => void;
}) {
	const { t: adminT, label: adminLabel } = useAdminCopy();
	const { request } = useAppAccount();
	const [text, setText] = useState("");
	const [items, setItems] = useState<RewardStudentItem[]>([]);
	const [locked, setLocked] = useState(false);
	const [status, setStatus] = useState("");
	const [activeIndex, setActiveIndex] = useState(-1);
	const listId = useId();
	const inputId = useId();

	useEffect(() => {
		if (!selectedStudent) return;
		setText(adminT("valueValue", { v0: String(selectedStudent.displayName), v1: String(selectedStudent.email) }));
		setLocked(true);
	}, [selectedStudent, adminT]);

	useEffect(() => {
		if (locked || text.trim().length < 2) {
			setItems([]);
			setStatus("");
			return;
		}
		const abort = new AbortController();
		const timer = setTimeout(() => {
			setStatus(adminT("searchingLearners"));
			void request(
				`/api/v1/admin/rewards/students?q=${encodeURIComponent(text.trim())}`,
				decodeStudentSearch,
				{ signal: abort.signal },
			)
				.then((rows) => {
					if (abort.signal.aborted) return;
					setItems(rows);
					onResults?.(rows);
					setStatus(rows.length ? "" : adminT("noMatchingLearnersFound"));
				})
				.catch(() => {
					if (!abort.signal.aborted) {
						setStatus(adminT("couldnTFindLearnersTryAgain"));
					}
				});
		}, 220);
		return () => {
			clearTimeout(timer);
			abort.abort();
		};
	}, [text, locked, request, onResults, adminT]);

	function choose(student: RewardStudentItem) {
		setText(adminT("valueValue", { v0: String(student.displayName), v1: String(student.email) }));
		setLocked(true);
		setItems([]);
		setActiveIndex(-1);
		onSelect(student);
	}

	function clearSelection() {
		setText("");
		setLocked(false);
		setItems([]);
		setStatus("");
		setActiveIndex(-1);
		onSelect(null);
	}

	return (
		<div className="ra-combobox">
			<label className="ra-field-label" htmlFor={inputId}>
				{adminLabel(label)}
			</label>
			<div className="ra-input-wrap">
				<Search size={16} className="ra-input-icon" aria-hidden="true" />
				<input
					id={inputId}
					role="combobox"
					aria-expanded={items.length > 0}
					aria-autocomplete="list"
					aria-controls={listId}
					aria-activedescendant={
						activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined
					}
					className="ra-input ra-input-with-icon"
					value={text}
					placeholder={adminLabel(placeholder)}
					maxLength={254}
					autoComplete="off"
					onChange={(event) => {
						setText(event.target.value);
						setLocked(false);
						onSelect(null);
						setActiveIndex(-1);
					}}
					onKeyDown={(event) => {
						if (event.key === "ArrowDown") {
							event.preventDefault();
							setActiveIndex((prev) => Math.min(prev + 1, items.length - 1));
						} else if (event.key === "ArrowUp") {
							event.preventDefault();
							setActiveIndex((prev) => Math.max(prev - 1, 0));
						} else if (event.key === "Enter" && items[activeIndex]) {
							event.preventDefault();
							choose(items[activeIndex]);
						} else if (event.key === "Escape") {
							setItems([]);
						}
					}}
				/>
				{text && (
					<button
						type="button"
						className="ra-input-clear"
						aria-label={adminT("clearSelectedLearner")}
						onClick={clearSelection}
					>
						<X size={15} aria-hidden="true" />
					</button>
				)}
			</div>
			{items.length > 0 && (
				<div
					id={listId}
					className="ra-combobox-menu"
					role="listbox"
					aria-label={adminT("learnerResults")}
				>
					{items.map((student, index) => (
						<button
							key={student._id}
							type="button"
							id={`${listId}-${index}`}
							role="option"
							tabIndex={-1}
							aria-selected={activeIndex === index}
							className="ra-combobox-option"
							onClick={() => choose(student)}
						>
							<span className="ra-student-avatar" aria-hidden="true">
								{student.avatarUrl?.startsWith("/user-media/avatars/") ? (
									// biome-ignore lint/performance/noImgElement: Account-scoped avatar served by SignVoice.
									<img src={student.avatarUrl} alt="" width={34} height={34} />
								) : (
									(student.displayName.trim()[0] || "H").toLocaleUpperCase("vi")
								)}
							</span>
							<span className="ra-combobox-option-copy">
								<strong>{student.displayName}</strong>
								<small>{student.email}</small>
							</span>
						</button>
					))}
				</div>
			)}
			{!locked && text.trim().length >= 2 && status && (
				<small className="ra-field-hint" role="status">
					{status}
				</small>
			)}
		</div>
	);
}

export function RewardCombobox({
	items,
	value,
	onChange,
	disabled = false,
	label = "1 · Chọn phần thưởng",
}: {
	items: readonly RewardDefinitionItem[];
	value: string;
	onChange: (rewardId: string) => void;
	disabled?: boolean;
	label?: string;
}) {
	const { t: adminT, label: adminLabel } = useAdminCopy();
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [activeIndex, setActiveIndex] = useState(0);
	const rootRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const listId = useId();
	const triggerId = useId();

	const selected = useMemo(
		() => items.find((item) => item._id === value) ?? null,
		[items, value],
	);

	const filtered = useMemo(() => {
		const trimmed = query.trim().toLowerCase();
		if (!trimmed) return items;
		return items.filter(
			(item) =>
				item.name.toLowerCase().includes(trimmed) ||
				rewardKindLabel(item.kind).toLowerCase().includes(trimmed),
		);
	}, [items, query]);

	useEffect(() => {
		if (!open) return;
		function handleOutside(event: MouseEvent) {
			if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
				setOpen(false);
			}
		}
		document.addEventListener("mousedown", handleOutside);
		return () => document.removeEventListener("mousedown", handleOutside);
	}, [open]);

	useEffect(() => {
		if (open) {
			setActiveIndex(0);
			requestAnimationFrame(() => inputRef.current?.focus());
		}
	}, [open]);

	function selectItem(item: RewardDefinitionItem) {
		onChange(item._id);
		setOpen(false);
		setQuery("");
	}

	return (
		<div className="ra-combobox" ref={rootRef}>
			<label className="ra-field-label" htmlFor={triggerId}>
				{adminLabel(label)}
			</label>
			<button
				id={triggerId}
				type="button"
				role="combobox"
				aria-expanded={open}
				aria-controls={listId}
				aria-haspopup="listbox"
				disabled={disabled}
				className="ra-reward-picker-trigger"
				onClick={() => setOpen((prev) => !prev)}
			>
				{selected ? (
					<span className="ra-reward-picker-value">
						<RewardVisual
							kind={selected.kind}
							icon={selected.icon}
							frameStyle={selected.frameStyle}
							avatarKey={selected.avatarKey}
							tier={selected.tier}
							size="sm"
						/>
						<span className="ra-reward-picker-copy">
							<strong>{selected.name}</strong>
							<small>
								{adminLabel(rewardKindLabel(selected.kind))} ·{" "}
								{adminLabel(formatRequirementText(selected.criteria, selected.description))}
							</small>
						</span>
					</span>
				) : (
					<span className="ra-reward-picker-placeholder">
						{adminT("selectAnEnabledReward")}</span>
				)}
				<ChevronDown size={18} className="ra-chevron" aria-hidden="true" />
			</button>

			{open && (
				<div className="ra-combobox-menu ra-reward-menu">
					<div className="ra-menu-search">
						<Search size={15} className="ra-input-icon" aria-hidden="true" />
						<input
							ref={inputRef}
							type="search"
							className="ra-input ra-input-with-icon"
							placeholder={adminT("filterRewards")}
							aria-label={adminT("filterRewards1033")}
							value={query}
							onChange={(event) => {
								setQuery(event.target.value);
								setActiveIndex(0);
							}}
							onKeyDown={(event) => {
								if (event.key === "ArrowDown") {
									event.preventDefault();
									setActiveIndex((prev) =>
										Math.min(prev + 1, Math.max(0, filtered.length - 1)),
									);
								} else if (event.key === "ArrowUp") {
									event.preventDefault();
									setActiveIndex((prev) => Math.max(prev - 1, 0));
								} else if (event.key === "Enter" && filtered[activeIndex]) {
									event.preventDefault();
									selectItem(filtered[activeIndex]);
								} else if (event.key === "Escape") {
									event.preventDefault();
									setOpen(false);
								}
							}}
						/>
					</div>
					<div
						id={listId}
						role="listbox"
						aria-label={adminT("enabledRewards")}
						className="ra-reward-menu-list"
					>
						{filtered.length === 0 ? (
							<p className="ra-menu-empty">
								{adminT("noMatchingEnabledRewards")}</p>
						) : (
							filtered.map((item, index) => {
								const isSelected = item._id === value;
								return (
									<button
										key={item._id}
										type="button"
										role="option"
										aria-selected={isSelected || activeIndex === index}
										className={`ra-combobox-option${isSelected ? " is-selected" : ""}`}
										onClick={() => selectItem(item)}
									>
										<RewardVisual
											kind={item.kind}
											icon={item.icon}
											frameStyle={item.frameStyle}
											avatarKey={item.avatarKey}
											tier={item.tier}
											size="sm"
										/>
										<span className="ra-combobox-option-copy">
											<strong>{item.name}</strong>
											<small>
												{adminLabel(rewardKindLabel(item.kind))} ·{" "}
												{adminLabel(formatRequirementText(item.criteria, item.description))}
											</small>
										</span>
										<TierBadge tier={item.tier} />
										{isSelected && (
											<Check
												size={16}
												className="ra-check-icon"
												aria-hidden="true"
											/>
										)}
									</button>
								);
							})
						)}
					</div>
				</div>
			)}
		</div>
	);
}

export function RewardEditorDrawer({
	open,
	draft,
	canWrite,
	busy,
	preview,
	pool,
	codes,
	onCodesChange,
	onChange,
	onClose,
	onSave,
	onPreview,
	onCheckPool,
	onImportCodes,
}: {
	open: boolean;
	draft: RewardDefinitionItem;
	canWrite: boolean;
	busy: boolean;
	preview?: { count: number; sampled: number; exact: boolean };
	pool?: number;
	codes: string;
	onCodesChange: (next: string) => void;
	onChange: <K extends keyof RewardDefinitionItem>(
		key: K,
		value: RewardDefinitionItem[K],
	) => void;
	onClose: () => void;
	onSave: (event: FormEvent) => Promise<void>;
	onPreview: () => void;
	onCheckPool: () => void;
	onImportCodes: () => void;
}) {
	const { t: adminT, label: adminLabel } = useAdminCopy();
	const drawerRef = useRef<HTMLDivElement>(null);
	const titleId = useId();
	const invalidDates = Boolean(
		draft.validFrom && draft.validTo && draft.validFrom > draft.validTo,
	);

	useEffect(() => {
		if (!open) return;
		const prevOverflow = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		const timer = setTimeout(() => {
			if (canWrite) {
				drawerRef.current
					?.querySelector<HTMLInputElement>("input[name='reward-name']")
					?.focus({ preventScroll: true });
			} else {
				drawerRef.current?.focus({ preventScroll: true });
			}
		}, 16);
		return () => {
			clearTimeout(timer);
			document.body.style.overflow = prevOverflow;
		};
	}, [open, canWrite]);

	if (!open) return null;

	const liveSampleMessage = renderCongratulationPreview(draft.message, {
		ten: "Minh Anh",
		ngay: draft.criteria.threshold,
		phan_thuong: draft.name || adminT("rewardName"),
	});

	function appendToken(token: string) {
		const current = draft.message ?? "";
		const next = current ? `${current} ${token}` : token;
		if (next.length <= 160) {
			onChange("message", next);
		}
	}

	function handleKindChange(nextKind: RewardKind) {
		onChange("kind", nextKind);
		if (nextKind === "AVATAR_FRAME" && !isValidFrameStyle(draft.frameStyle)) {
			onChange("frameStyle", "bronze");
		}
		if (nextKind === "AVATAR_PICTURE" && !isValidAvatarKey(draft.avatarKey)) {
			onChange("avatarKey", "avatar-01");
		}
		if (
			(nextKind === "BADGE" ||
				nextKind === "TITLE" ||
				nextKind === "VOUCHER_CODE") &&
			!isBadgeSvgIcon(draft.icon)
		) {
			onChange("icon", "badge-01");
		}
	}

	return (
		<div className="ra-drawer-backdrop">
			<button
				type="button"
				className="ra-backdrop-dismiss"
				tabIndex={-1}
				aria-label={adminT("closeEditor")}
				disabled={busy}
				onClick={onClose}
			/>
			<div
				ref={drawerRef}
				id="reward-editor"
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				tabIndex={-1}
				className="ra-drawer"
				onKeyDown={(event) => {
					if (event.key === "Escape" && !busy) {
						event.preventDefault();
						onClose();
					}
				}}
			>
				<div className="ra-drawer-header">
					<div>
						<h2 id={titleId}>
							{draft._id
								? canWrite
									? adminT("editReward")
									: adminT("rewardDetails")
								: adminT("addNewReward")}
						</h2>
						<p className="ra-drawer-sub">
							{adminLabel(draft._id
								? `${rewardKindLabel(draft.kind)} · Đã cấp ${draft.grantedCount} lượt`
								: "Thiết lập hình ảnh, hạng, điều kiện và lời chúc mừng.")}
						</p>
					</div>
					<button
						type="button"
						className="qt-icon-btn"
						aria-label={adminT("closeEditor")}
						disabled={busy}
						onClick={onClose}
					>
						<X size={20} aria-hidden="true" />
					</button>
				</div>

				<form
					className="ra-drawer-form"
					onSubmit={(event) => void onSave(event)}
				>
					<div className="ra-drawer-body">
						<section
							className="ra-live-preview"
							aria-label={adminT("rewardPreview")}
						>
							<div className="ra-live-preview-top">
								<RewardVisual
									kind={draft.kind}
									icon={draft.icon}
									frameStyle={draft.frameStyle}
									avatarKey={draft.avatarKey}
									tier={draft.tier}
									size="lg"
								/>
								<div className="ra-live-preview-meta">
									<div className="ra-live-preview-badges">
										<TierBadge tier={draft.tier} />
										<span className="ra-kind-pill">
											{adminLabel(rewardKindLabel(draft.kind))}
										</span>
										<span
											className={`ra-status-dot ${draft.active ? "is-on" : "is-off"}`}
										>
											{draft.active ? adminT("enabled") : adminT("disabled")}
										</span>
									</div>
									<h3>{draft.name.trim() || adminT("rewardName")}</h3>
									<p className="ra-live-preview-req">
										{adminLabel(formatRequirementText(draft.criteria, draft.description))}
									</p>
								</div>
							</div>
							<div className="ra-live-message-sample">
								<span className="ra-live-message-kicker">
									<Sparkles size={14} aria-hidden="true" />
									{adminT("messageTemplateForRewardRecipients")}</span>
								<p>{liveSampleMessage}</p>
							</div>
						</section>

						<fieldset disabled={!canWrite || busy} className="ra-form-fieldset">
							<div className="ra-form-grid-2">
								<label className="ra-field ra-field-span-2">
									<span className="ra-field-label">{adminT("rewardName")}</span>
									<input
										name="reward-name"
										className="ra-input"
										required
										maxLength={100}
										placeholder={adminT("eGHTMMUTi")}
										value={draft.name}
										onChange={(event) => onChange("name", event.target.value)}
									/>
								</label>

								<label className="ra-field">
									<span className="ra-field-label">{adminT("type")}</span>
									<select
										className="ra-input"
										value={draft.kind}
										disabled={draft.grantedCount > 0}
										onChange={(event) =>
											handleKindChange(event.target.value as RewardKind)
										}
									>
										{REWARD_KINDS.map((kind) => (
											<option key={kind.value} value={kind.value}>
												{adminLabel(kind.label)}
											</option>
										))}
									</select>
								</label>

								<label className="ra-field">
									<span className="ra-field-label">{adminT("tier")}</span>
									<select
										className="ra-input"
										value={draft.tier}
										onChange={(event) =>
											onChange("tier", event.target.value as RewardTier)
										}
									>
										{REWARD_TIERS.map((tier) => (
											<option key={tier.value} value={tier.value}>
												{adminLabel(tier.label)}
											</option>
										))}
									</select>
								</label>

								<label className="ra-field ra-field-span-2">
									<span className="ra-field-label">{adminT("description")}</span>
									<textarea
										className="ra-input ra-textarea"
										maxLength={500}
										placeholder={adminT("brieflyDescribeTheRewardOrHowToEarn")}
										value={draft.description}
										onChange={(event) =>
											onChange("description", event.target.value)
										}
									/>
								</label>

								<div className="ra-field ra-field-span-2">
									<div className="ra-field-label-row">
										<label
											className="ra-field-label"
											htmlFor="ra-congrats-input"
										>
											{adminT("congratulationsMessage")}</label>
										<span className="ra-char-count">
											{(draft.message || "").length}/160
										</span>
									</div>
									<textarea
										id="ra-congrats-input"
										className="ra-input ra-textarea ra-textarea-sm"
										maxLength={160}
										placeholder="Chúc mừng {ten}! Bạn đã mở khóa {phan_thuong}."
										value={draft.message || ""}
										onChange={(event) =>
											onChange("message", event.target.value)
										}
									/>
									<div className="ra-token-bar">
										<small className="ra-field-hint">
											{adminT("automaticVariables")}</small>
										{(["{ten}", "{phan_thuong}", "{ngay}"] as const).map(
											(token) => (
												<button
													key={token}
													type="button"
													className="ra-token-btn"
													onClick={() => appendToken(token)}
												>
													{token}
												</button>
											),
										)}
									</div>
								</div>
							</div>

							{draft.kind === "AVATAR_FRAME" && (
								<fieldset className="ra-picker-block">
									<legend className="ra-field-label">
										{adminT("avatarFrameStyle16SvgDesigns")}</legend>
									<small className="ra-field-hint">
										{adminT("theFrameAppearsAroundTheAvatarWithoutCropping")}</small>
									<div className="ra-frame-grid">
										{REWARD_FRAME_OPTIONS.map((style) => {
											const active =
												(draft.frameStyle || "bronze") === style.key;
											return (
												<button
													key={style.key}
													type="button"
													className={`ra-frame-tile${active ? " is-selected" : ""}`}
													aria-label={adminLabel(style.label)}
													aria-pressed={active}
													onClick={() => onChange("frameStyle", style.key)}
												>
													<RewardVisual
														kind="AVATAR_FRAME"
														frameStyle={style.key}
														size="md"
													/>
													<span>{adminLabel(style.label)}</span>
												</button>
											);
										})}
									</div>
								</fieldset>
							)}

							{draft.kind === "AVATAR_PICTURE" && (
								<fieldset className="ra-picker-block">
									<legend className="ra-field-label">
										{adminT("avatar24Designs")}</legend>
									<div className="ra-avatar-grid">
										{REWARD_AVATAR_KEYS.map((key) => {
											const active = (draft.avatarKey || "avatar-01") === key;
											return (
												<button
													key={key}
													type="button"
													className={`ra-avatar-tile${active ? " is-selected" : ""}`}
													aria-label={key}
													aria-pressed={active}
													onClick={() => onChange("avatarKey", key)}
												>
													<RewardVisual
														kind="AVATAR_PICTURE"
														avatarKey={key}
														size="md"
													/>
													<span>{key.replace("avatar-", "#")}</span>
												</button>
											);
										})}
									</div>
								</fieldset>
							)}

							{(draft.kind === "BADGE" ||
								draft.kind === "TITLE" ||
								draft.kind === "VOUCHER_CODE") && (
								<fieldset className="ra-picker-block">
									<legend className="ra-field-label">
										{adminT("badgeIconBadge01ToBadge24")}</legend>
									<small className="ra-field-hint">
										{adminT("chooseAnSvgIconByTier")}{!isBadgeSvgIcon(draft.icon) && draft.icon
											? adminT("usingFallbackIconValue", { v0: String(draft.icon) })
											: ""}
									</small>
									<div className="ra-badge-grid">
										{REWARD_BADGE_ICONS.map((badge) => {
											const active = draft.icon === badge.key;
											return (
												<button
													key={badge.key}
													type="button"
													className={`ra-badge-tile${active ? " is-selected" : ""}`}
													aria-label={badge.key}
													aria-pressed={active}
													onClick={() => onChange("icon", badge.key)}
												>
													<RewardVisual
														kind="BADGE"
														icon={badge.key}
														tier={badge.tier}
														size="sm"
													/>
													<span>{badge.key.replace("badge-", "")}</span>
												</button>
											);
										})}
									</div>
								</fieldset>
							)}

							<div className="ra-form-grid-2">
								<label className="ra-field">
									<span className="ra-field-label">{adminT("rewardRequirements")}</span>
									<select
										className="ra-input"
										value={draft.criteria.type}
										onChange={(event) => {
											const nextType = event.target.value;
											onChange("criteria", {
												...draft.criteria,
												type: nextType,
											});
											if (nextType !== "STREAK_DAYS") {
												onChange("oncePerUser", true);
											}
										}}
									>
										{REWARD_CRITERIA_OPTIONS.map((option) => (
											<option key={option.value} value={option.value}>
												{adminLabel(option.label)}
											</option>
										))}
									</select>
								</label>

								<label className="ra-field">
									<span className="ra-field-label">{adminT("threshold")}</span>
									<input
										className="ra-input"
										required
										type="number"
										min={1}
										step={1}
										value={draft.criteria.threshold}
										onChange={(event) =>
											onChange("criteria", {
												...draft.criteria,
												threshold: Number(event.target.value),
											})
										}
									/>
								</label>
							</div>

							<div className="ra-toggle-stack">
								<label className="ra-check-row">
									<input
										type="checkbox"
										checked={draft.oncePerUser}
										disabled={
											draft.grantedCount > 0 ||
											draft.criteria.type !== "STREAK_DAYS"
										}
										onChange={(event) =>
											onChange("oncePerUser", event.target.checked)
										}
									/>
									<span>
										<strong>{adminT("oncePerPerson")}</strong>
										<small>
											{adminT("uncheckToAllowEarningItAgainForEach")}</small>
									</span>
								</label>

								<label className="ra-check-row">
									<input
										type="checkbox"
										checked={draft.active}
										onChange={(event) =>
											onChange("active", event.target.checked)
										}
									/>
									<span>
										<strong>{adminT("enableReward")}</strong>
										<small>
											{adminT("showToLearnersAndIncludeInAutomaticReward")}</small>
									</span>
								</label>
							</div>

							<details
								className="ra-advanced-box"
								open={Boolean(
									draft.maxGrants !== null ||
										draft.validFrom ||
										draft.validTo ||
										invalidDates,
								)}
							>
								<summary>{adminT("advancedLimitsValidityPeriod")}</summary>
								<div className="ra-advanced-body">
									<label className="ra-field ra-field-span-2">
										<span className="ra-field-label">
											{adminT("maximumTotalGrants")}</span>
										<input
											className="ra-input"
											type="number"
											min={0}
											step={1}
											placeholder={adminT("unlimited")}
											value={draft.maxGrants ?? ""}
											onChange={(event) =>
												onChange(
													"maxGrants",
													event.target.value === ""
														? null
														: Number(event.target.value),
												)
											}
										/>
									</label>

									<label className="ra-field">
										<span className="ra-field-label">{adminT("validFrom")}</span>
										<input
											className="ra-input"
											type="datetime-local"
											value={localDateTimeInput(draft.validFrom)}
											onChange={(event) =>
												onChange(
													"validFrom",
													event.target.value
														? new Date(event.target.value).toISOString()
														: null,
												)
											}
										/>
										<small className="ra-field-hint">
											{adminT("leaveBlankForNoLimit")}</small>
									</label>

									<label className="ra-field">
										<span className="ra-field-label">{adminT("validUntil")}</span>
										<input
											className="ra-input"
											type="datetime-local"
											value={localDateTimeInput(draft.validTo)}
											onChange={(event) =>
												onChange(
													"validTo",
													event.target.value
														? new Date(event.target.value).toISOString()
														: null,
												)
											}
										/>
										<small className="ra-field-hint">
											{adminT("leaveBlankForNoLimit")}</small>
									</label>
								</div>
								{invalidDates && (
									<p className="qt-field-error ra-date-error" role="alert">
										{adminT("endDateMustBeAfterStartDate")}</p>
								)}
							</details>
						</fieldset>

						{draft._id && (
							<section
								className="ra-drawer-tools"
								aria-label={adminT("previewToolsAndVoucherStock")}
							>
								<h3>{adminT("quickCheck")}</h3>
								<div className="ra-tool-row">
									<button
										type="button"
										className="qt-btn qt-btn-outline qt-btn-sm"
										disabled={busy}
										onClick={onPreview}
									>
										<Eye size={16} aria-hidden="true" />
										{adminT("previewBeforeEnabling")}</button>
									{draft.kind === "VOUCHER_CODE" && (
										<button
											type="button"
											className="qt-btn qt-btn-outline qt-btn-sm"
											disabled={busy}
											onClick={onCheckPool}
										>
											<KeyRound size={16} aria-hidden="true" />
											{adminT("checkVoucherStock")}</button>
									)}
								</div>
								<small className="ra-field-hint">
									{adminT("saveTheConfigurationBeforePreviewingAPreviewDoesn")}</small>
								{preview !== undefined && (
									<p
										className="ra-tool-status"
										role="status"
										aria-atomic="true"
									>
										{adminT("ifEnabled")}{" "}{preview.exact ? "" : adminT("atLeast")}
										{preview.count} {" "}{adminT("peopleWillReceiveItWhenChecked")}{!preview.exact && (
											<>
												{" "}
												{adminT("checked")}{" "}{preview.sampled} {" "}{adminT("accountsTheseArePartialResultsNotASystem")}</>
										)}
									</p>
								)}
								{pool !== undefined && (
									<p className="ra-tool-status" role="status">
										{adminT("remaining")}{" "}{pool} {" "}{adminT("unassignedCodes")}</p>
								)}

								{draft.kind === "VOUCHER_CODE" && canWrite && (
									<div className="ra-voucher-import">
										<label className="ra-field">
											<span className="ra-field-label">
												{adminT("voucherCodesOnePerLine")}</span>
											<textarea
												className="ra-input ra-textarea"
												value={codes}
												onChange={(event) => onCodesChange(event.target.value)}
												autoComplete="off"
												placeholder="SV2026-AAA1&#10;SV2026-AAA2"
											/>
										</label>
										<button
											type="button"
											className="qt-btn qt-btn-soft qt-btn-sm"
											disabled={busy || !codes.trim()}
											onClick={onImportCodes}
										>
											<Upload size={16} aria-hidden="true" />
											{adminT("importCodes")}</button>
									</div>
								)}
							</section>
						)}
					</div>

					<div className="ra-drawer-footer">
						<button
							type="button"
							className="qt-btn qt-btn-outline"
							disabled={busy}
							onClick={onClose}
						>
							{adminT("cancel")}</button>
						{canWrite && (
							<button
								type="submit"
								className="qt-btn qt-btn-primary"
								disabled={busy || invalidDates}
							>
								{busy ? adminT("saving1086") : adminT("saveReward")}
							</button>
						)}
					</div>
				</form>
			</div>
		</div>
	);
}
