"use client";

import { ChevronDown, ChevronUp, Eye, EyeOff, Lock } from "lucide-react";
import dynamic from "next/dynamic";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import {
	adminPermissionGroups,
	adminPermissionLabels,
	mapAdminApiError,
	validateAdminNewPassword,
} from "./quan-tri-data";

export const ModalDialog = dynamic(() =>
	import("../tu-dien/library-controls").then((module) => module.ModalDialog),
);

export function AdminSelectField({
	label,
	value,
	options,
	disabled = false,
	searchable = false,
	error,
	testId,
	onChange,
}: {
	label: string;
	value: string;
	options: ReadonlyArray<{ value: string; label: string }>;
	disabled?: boolean;
	searchable?: boolean;
	error?: string;
	testId?: string;
	onChange: (value: string) => void;
}) {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const triggerRef = useRef<HTMLButtonElement>(null);
	const searchInputRef = useRef<HTMLInputElement>(null);
	const labelId = useId();
	const currentLabel =
		options.find((opt) => opt.value === value)?.label ??
		`Chọn ${label.toLowerCase()}`;
	const showSearch = searchable || options.length > 8;
	const filtered = options.filter((opt) =>
		opt.label.toLowerCase().includes(query.trim().toLowerCase()),
	);

	function close() {
		setOpen(false);
		setQuery("");
	}

	return (
		<div className="qt-field">
			<div className="qt-select-wrap">
				<span id={labelId} className="qt-select-label">
					{label}
				</span>
				<button
					ref={triggerRef}
					type="button"
					className="qt-select-trigger"
					aria-labelledby={labelId}
					aria-haspopup="listbox"
					aria-expanded={open}
					disabled={disabled || options.length === 0}
					data-testid={testId}
					onClick={() => {
						if (!disabled && options.length > 0) setOpen(true);
					}}
				>
					<span className="truncate">{currentLabel}</span>
					{open ? (
						<ChevronUp size={20} aria-hidden="true" />
					) : (
						<ChevronDown size={20} aria-hidden="true" />
					)}
				</button>
			</div>
			{error && (
				<span className="qt-field-error" role="alert">
					{error}
				</span>
			)}

			{open && (
				<ModalDialog
					open={open}
					onClose={close}
					backdropLabel="Đóng lựa chọn"
					ariaLabel={`Chọn ${label.toLowerCase()}`}
					initialFocusRef={showSearch ? searchInputRef : undefined}
					returnFocusRef={triggerRef}
					panelClassName="qt-choice-dialog"
					testId={testId ? `${testId}-dialog` : "admin-choice-dialog"}
				>
					<div className="qt-choice-head">
						<h2>Chọn {label.toLowerCase()}</h2>
						<button
							type="button"
							className="qt-icon-btn"
							aria-label="Đóng lựa chọn"
							onClick={close}
						>
							<MaterialIcon name="close" className="size-5" />
						</button>
					</div>
					{showSearch && (
						<div className="qt-choice-search">
							<div className="qt-search-form">
								<MaterialIcon
									name="search"
									className="size-5 text-muted-foreground"
								/>
								<input
									ref={searchInputRef}
									type="search"
									className="qt-search-input"
									placeholder="Tìm trong danh sách"
									aria-label="Tìm trong danh sách"
									value={query}
									onChange={(event) => setQuery(event.currentTarget.value)}
								/>
								{query && (
									<button
										type="button"
										className="qt-search-btn"
										aria-label="Xóa từ khóa"
										onClick={() => {
											setQuery("");
											searchInputRef.current?.focus();
										}}
									>
										<MaterialIcon name="close" className="size-5" />
									</button>
								)}
							</div>
						</div>
					)}
					<div className="qt-choice-list" role="listbox" aria-label={label}>
						{filtered.length === 0 ? (
							<p className="p-6 text-sm text-muted-foreground">
								Không tìm thấy lựa chọn phù hợp.
							</p>
						) : (
							filtered.map((opt) => {
								const selected = opt.value === value;
								return (
									<button
										key={opt.value || "__empty__"}
										type="button"
										role="option"
										aria-selected={selected}
										className="qt-choice-row"
										data-testid={
											testId
												? `${testId}-option-${opt.value || "ALL"}`
												: undefined
										}
										onClick={() => {
											onChange(opt.value);
											close();
										}}
									>
										<span>{opt.label}</span>
										<MaterialIcon
											name={
												selected ? "check_circle" : "radio_button_unchecked"
											}
											className="size-[22px] shrink-0"
										/>
									</button>
								);
							})
						)}
					</div>
				</ModalDialog>
			)}
		</div>
	);
}

export function AdminSection({
	title,
	description,
	icon,
	children,
}: {
	title: string;
	description?: string;
	icon?: ReactNode;
	children: ReactNode;
}) {
	return (
		<section className="qt-section-card">
			<div className="qt-section-head">
				{icon && <span className="text-primary">{icon}</span>}
				<h3>{title}</h3>
			</div>
			{description && <p className="qt-section-desc">{description}</p>}
			{children}
		</section>
	);
}

export function AdminPermissionPicker({
	selected,
	allowed,
	onChange,
}: {
	selected: ReadonlySet<string>;
	allowed: ReadonlySet<string>;
	onChange: ((next: Set<string>) => void) | null;
}) {
	const [expandedGroups, setExpandedGroups] = useState<Set<string>>(
		() => new Set(["Khu vực truy cập"]),
	);

	function toggleGroupExpand(title: string) {
		setExpandedGroups((prev) => {
			const next = new Set(prev);
			if (next.has(title)) next.delete(title);
			else next.add(title);
			return next;
		});
	}

	return (
		<div className="qt-perm-picker" data-testid="admin-permission-picker">
			<div>
				<h3 className="m-0 text-base font-medium">
					Bộ quyền · {selected.size} đã chọn
				</h3>
				<p className="mt-1 mb-0 text-sm text-muted-foreground">
					{onChange === null
						? "Mở từng nhóm để xem quyền được cấp."
						: "Mở từng nhóm để chọn quyền. Thay đổi chỉ có hiệu lực sau khi lưu."}
				</p>
			</div>

			{adminPermissionGroups.map((group) => {
				const isExpanded = expandedGroups.has(group.title);
				const selectedInGroup = group.permissions.filter((p) =>
					selected.has(p),
				).length;
				const eligible = group.permissions.filter((p) => allowed.has(p));
				const allEligibleSelected =
					eligible.length > 0 && eligible.every((p) => selected.has(p));

				return (
					<div key={group.title} className="qt-perm-group">
						<button
							type="button"
							className="qt-perm-group-head"
							aria-expanded={isExpanded}
							onClick={() => toggleGroupExpand(group.title)}
						>
							<span>
								<span className="qt-perm-group-title">{group.title}</span>
								<span className="qt-perm-group-sub">
									{selectedInGroup}/{group.permissions.length} quyền đã chọn
								</span>
							</span>
							{isExpanded ? (
								<ChevronUp size={18} aria-hidden="true" />
							) : (
								<ChevronDown size={18} aria-hidden="true" />
							)}
						</button>
						{isExpanded && (
							<div className="qt-perm-group-body">
								{onChange !== null && eligible.length > 0 && (
									<button
										type="button"
										className="qt-perm-toggle-all"
										onClick={() => {
											const next = new Set(selected);
											if (allEligibleSelected) {
												for (const p of eligible) next.delete(p);
											} else {
												for (const p of eligible) next.add(p);
											}
											onChange(next);
										}}
									>
										{allEligibleSelected ? "Bỏ chọn nhóm" : "Chọn nhóm"}
									</button>
								)}
								{group.permissions.map((perm) => {
									const checked = selected.has(perm);
									const canToggle = onChange !== null && allowed.has(perm);
									return (
										<label
											key={perm}
											className="qt-perm-item"
											aria-disabled={!canToggle}
										>
											<span>{adminPermissionLabels[perm] ?? perm}</span>
											<input
												type="checkbox"
												checked={checked}
												disabled={!canToggle}
												data-testid={`admin-perm-${perm}`}
												onChange={(event) => {
													if (!canToggle || !onChange) return;
													const next = new Set(selected);
													if (event.currentTarget.checked) next.add(perm);
													else next.delete(perm);
													onChange(next);
												}}
											/>
										</label>
									);
								})}
							</div>
						)}
					</div>
				);
			})}
		</div>
	);
}

export function AdminPasswordDialog({
	open,
	userId,
	name,
	onClose,
	onResetPassword,
}: {
	open: boolean;
	userId: string;
	name: string;
	onClose: () => void;
	onResetPassword: (userId: string, newPassword: string) => Promise<void>;
}) {
	const [password, setPassword] = useState("");
	const [repeat, setRepeat] = useState("");
	const [showPassword, setShowPassword] = useState(false);
	const [showRepeat, setShowRepeat] = useState(false);
	const [fieldErrors, setFieldErrors] = useState<{
		password?: string;
		repeat?: string;
	} | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const pwdId = useId();
	const repId = useId();

	useEffect(() => {
		if (!open) {
			setPassword("");
			setRepeat("");
			setShowPassword(false);
			setShowRepeat(false);
			setFieldErrors(null);
			setError(null);
			setSaving(false);
		}
	}, [open]);

	function handleClose() {
		if (saving) return;
		setPassword("");
		setRepeat("");
		onClose();
	}

	async function handleSubmit(event: React.FormEvent) {
		event.preventDefault();
		if (saving) return;
		const validation = validateAdminNewPassword(password, repeat);
		if (validation) {
			setFieldErrors(validation);
			return;
		}
		setFieldErrors(null);
		setError(null);
		setSaving(true);
		const secretToSend = password;
		try {
			await onResetPassword(userId, secretToSend);
			setPassword("");
			setRepeat("");
			onClose();
		} catch (err) {
			setPassword("");
			setRepeat("");
			setError(
				mapAdminApiError(
					err,
					"Chưa đặt lại được mật khẩu. Hãy thử lại.",
					"password",
				),
			);
		} finally {
			setSaving(false);
		}
	}

	if (!open) return null;

	return (
		<ModalDialog
			open={open}
			onClose={handleClose}
			canClose={!saving}
			dismissOnBackdrop={false}
			ariaLabel="Đặt lại mật khẩu"
			testId="admin-password-dialog"
			panelClassName="qt-dialog"
		>
			<h2>Đặt lại mật khẩu</h2>
			<p className="font-medium text-foreground">Tài khoản: {name}</p>
			<p>
				Thao tác này thu hồi các phiên đăng nhập và liên kết đặt lại mật khẩu
				cũ của tài khoản. Người dùng cần đăng nhập lại bằng mật khẩu mới.
			</p>

			<form
				className="mt-4 flex flex-col gap-4"
				onSubmit={(event) => void handleSubmit(event)}
			>
				<div className="qt-field">
					<label htmlFor={pwdId} className="qt-field-label">
						Mật khẩu mới
					</label>
					<div className="qt-field-box">
						<Lock
							size={18}
							className="shrink-0 text-muted-foreground"
							aria-hidden="true"
						/>
						<input
							id={pwdId}
							type={showPassword ? "text" : "password"}
							className="qt-field-input"
							placeholder="Nhập mật khẩu mới cho tài khoản"
							autoComplete="new-password"
							maxLength={128}
							value={password}
							disabled={saving}
							data-testid="admin-reset-password-input"
							onChange={(event) => {
								setPassword(event.currentTarget.value);
								if (fieldErrors?.password) {
									setFieldErrors((prev) => ({ ...prev, password: undefined }));
								}
							}}
						/>
						<button
							type="button"
							className="qt-icon-btn"
							aria-label={showPassword ? "Ẩn mật khẩu mới" : "Hiện mật khẩu mới"}
							disabled={saving}
							onClick={() => setShowPassword((prev) => !prev)}
						>
							{showPassword ? (
								<EyeOff size={18} aria-hidden="true" />
							) : (
								<Eye size={18} aria-hidden="true" />
							)}
						</button>
					</div>
					<span className="qt-field-hint">
						Dùng 8–128 ký tự, gồm chữ cái và số.
					</span>
					{fieldErrors?.password && (
						<span
							className="qt-field-error"
							role="alert"
							data-testid="admin-reset-password-error"
						>
							{fieldErrors.password}
						</span>
					)}
				</div>

				<div className="qt-field">
					<label htmlFor={repId} className="qt-field-label">
						Nhập lại mật khẩu mới
					</label>
					<div className="qt-field-box">
						<Lock
							size={18}
							className="shrink-0 text-muted-foreground"
							aria-hidden="true"
						/>
						<input
							id={repId}
							type={showRepeat ? "text" : "password"}
							className="qt-field-input"
							placeholder="Nhập lại chính xác mật khẩu mới"
							autoComplete="new-password"
							maxLength={128}
							value={repeat}
							disabled={saving}
							data-testid="admin-reset-repeat-input"
							onChange={(event) => {
								setRepeat(event.currentTarget.value);
								if (fieldErrors?.repeat) {
									setFieldErrors((prev) => ({ ...prev, repeat: undefined }));
								}
							}}
						/>
						<button
							type="button"
							className="qt-icon-btn"
							aria-label={
								showRepeat
									? "Ẩn nhập lại mật khẩu mới"
									: "Hiện nhập lại mật khẩu mới"
							}
							disabled={saving}
							onClick={() => setShowRepeat((prev) => !prev)}
						>
							{showRepeat ? (
								<EyeOff size={18} aria-hidden="true" />
							) : (
								<Eye size={18} aria-hidden="true" />
							)}
						</button>
					</div>
					{fieldErrors?.repeat && (
						<span
							className="qt-field-error"
							role="alert"
							data-testid="admin-reset-repeat-error"
						>
							{fieldErrors.repeat}
						</span>
					)}
				</div>

				{error && (
					<div
						className="qt-dialog-error"
						role="alert"
						data-testid="admin-reset-submit-error"
					>
						{error}
					</div>
				)}

				<div className="qt-dialog-actions">
					<button
						type="button"
						className="qt-btn qt-btn-text"
						disabled={saving}
						onClick={handleClose}
					>
						Hủy
					</button>
					<button
						type="submit"
						className="qt-btn qt-btn-primary"
						disabled={saving}
						data-testid="admin-reset-submit"
					>
						{saving ? "Đang lưu..." : "Lưu mật khẩu mới"}
					</button>
				</div>
			</form>
		</ModalDialog>
	);
}
