"use client";

import { ChevronDown, ChevronUp, Eye, EyeOff, Lock, ShieldX } from "lucide-react";
import dynamic from "next/dynamic";
import { type ReactNode, useEffect, useId, useState } from "react";
import { AppLink } from "../../../../components/app-link";
import {
	type AdminBadgeVariant,
	adminPermissionGroups,
	adminPermissionLabels,
	mapAdminApiError,
	validateAdminNewPassword,
} from "./quan-tri-data";

export { SelectField as AdminSelectField } from "../../../../components/ui-app/select-field";

export const ModalDialog = dynamic(() =>
	import("../tu-dien/library-controls").then((module) => module.ModalDialog),
);

export function AdminBadge({
	variant = "neutral",
	className = "",
	children,
}: {
	variant?: AdminBadgeVariant;
	className?: string;
	children: ReactNode;
}) {
	return (
		<span className={`qt-badge qt-badge-${variant}${className ? ` ${className}` : ""}`}>
			{children}
		</span>
	);
}

export function AdminAccessDenied({
	testId,
	routeLabel,
	canBackOverview = false,
}: {
	testId: string;
	routeLabel?: string;
	canBackOverview?: boolean;
}) {
	return (
		<div className="qt-page" data-testid={testId}>
			<div className="qt-denied-card" role="status">
				<div className="qt-denied-icon" aria-hidden="true">
					<ShieldX size={32} />
				</div>
				<div className="qt-denied-copy">
					<h1>Bạn không có quyền truy cập</h1>
					<p>
						Bạn không có quyền truy cập trang này.
						{routeLabel ? (
							<>
								{" "}
								Vai trò hiện tại không được cấp quyền xem mục{" "}
								<strong>{routeLabel}</strong>.
							</>
						) : (
							" Vui lòng liên hệ quản trị viên nếu bạn cần bổ sung quyền."
						)}
					</p>
				</div>
				<div className="qt-denied-actions">
					{canBackOverview && (
						<AppLink href="/app/quan-tri" className="qt-btn qt-btn-primary">
							Quay lại Tổng quan
						</AppLink>
					)}
					<AppLink href="/app" className="qt-btn qt-btn-outline">
						Về ứng dụng
					</AppLink>
				</div>
			</div>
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
				<h2>{title}</h2>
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
				<h3>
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
