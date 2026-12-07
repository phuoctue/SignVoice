"use client";

import {
	Fragment,
	useEffect,
	useId,
	useRef,
	useState,
	type FormEvent,
} from "react";
import { ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { frameOptions } from "../../../../components/reward-cosmetics";
import { Button } from "../../../../components/ui-app/button";
import { ApiError } from "../../../../lib/app-session";
import { apiErrorMessage } from "../../../../lib/api-errors";
import { record } from "../../../../lib/auth-session";
import {
	canManageRewards,
	criteriaOptions,
	decodeDefinitions,
	deleteResultMessage,
	newReward,
	rewardKinds,
	rewardPayload,
	rewardRequirement,
	type RewardDefinition,
	type RewardKind,
} from "../../../../lib/profile-rewards";
import { useLearningPage } from "../tu-dien/use-learning-page";
import { AchievementsPanel } from "./achievements-panel";
import { RewardCelebrationHost } from "./celebration-dialog";
import { RewardVisual } from "./reward-visuals";
import "./profile-rewards.css";

export { RewardCelebrationHost };

function friendlyError(error: unknown) {
	if (error instanceof ApiError) {
		if (error.status === 403)
			return "Bạn chưa có quyền thực hiện thao tác này.";
		if (error.status === 404)
			return "Phần thưởng đã bị xóa hoặc lưu trữ. Hãy tải lại danh sách.";
		if (error.status === 409)
			return "Phần thưởng đã có người nhận. Không thể đổi loại hoặc cách cấp lặp lại.";
		if (error.status === 400)
			return "Dữ liệu chưa hợp lệ. Kiểm tra tên, điều kiện và thời hạn rồi thử lại.";
		return apiErrorMessage(error, error.status);
	}
	return apiErrorMessage(error);
}
function localTime(value: string | null) {
	if (!value || !Number.isFinite(Date.parse(value))) return "";
	const date = new Date(value);
	return new Date(+date - date.getTimezoneOffset() * 60000)
		.toISOString()
		.slice(0, 16);
}
function Preview({ item }: { item: RewardDefinition }) {
	return (
		<RewardVisual
			kind={item.kind}
			frameStyle={item.kind === "AVATAR_FRAME" ? item.frameStyle : undefined}
			avatarKey={item.kind === "AVATAR_PICTURE" ? item.avatarKey : undefined}
			icon={item.icon || "★"}
			name={item.name}
			size={34}
		/>
	);
}
function RewardEditor({
	item,
	busy,
	onSave,
	onClose,
}: {
	item: RewardDefinition;
	busy: boolean;
	onSave: (draft: RewardDefinition) => Promise<void>;
	onClose: () => void;
}) {
	const [draft, setDraft] = useState(item),
		[error, setError] = useState("");
	const cosmeticId = useId();
	const form = useRef<HTMLFormElement>(null),
		errorRef = useRef<HTMLParagraphElement>(null);
	useEffect(() => {
		form.current?.querySelector("input")?.focus({ preventScroll: true });
	}, []);
	const update = <K extends keyof RewardDefinition>(
		key: K,
		value: RewardDefinition[K],
	) => setDraft((previous) => ({ ...previous, [key]: value }));
	async function save(event: FormEvent) {
		event.preventDefault();
		setError("");
		try {
			rewardPayload(draft);
		} catch (error) {
			setError((error as Error).message);
			requestAnimationFrame(() => errorRef.current?.focus());
			return;
		}
		try {
			await onSave(draft);
		} catch (error) {
			setError(friendlyError(error));
			requestAnimationFrame(() => errorRef.current?.focus());
		}
	}
	return (
		<form
			ref={form}
			className="profile-reward-editor"
			onSubmit={(event) => void save(event)}
			onKeyDown={(event) => {
				if (event.key === "Escape" && !busy) {
					event.preventDefault();
					onClose();
				}
			}}
			aria-label={item._id ? `Sửa ${item.name}` : "Thêm phần thưởng"}
		>
			<h4>{item._id ? "Chỉnh sửa phần thưởng" : "Thêm phần thưởng"}</h4>
			{error && (
				<p role="alert" tabIndex={-1} ref={errorRef}>
					{error}
				</p>
			)}
			<fieldset disabled={busy} className="profile-reward-fields">
				<label className="profile-reward-wide">
					Tên
					<input
						required
						maxLength={100}
						value={draft.name}
						onChange={(event) => update("name", event.target.value)}
						onInvalid={(event) =>
							event.currentTarget.setCustomValidity(
								"Vui lòng nhập tên phần thưởng.",
							)
						}
						onInput={(event) => event.currentTarget.setCustomValidity("")}
					/>
				</label>
				<label>
					Điều kiện
					<select
						aria-label="Điều kiện"
						value={draft.criteria.type}
						onChange={(event) =>
							setDraft((previous) => ({
								...previous,
								criteria: { ...previous.criteria, type: event.target.value },
								oncePerUser:
									event.target.value === "STREAK_DAYS"
										? previous.oncePerUser
										: true,
							}))
						}
					>
						{criteriaOptions.map(([value, label]) => (
							<option key={value} value={value}>
								{label}
							</option>
						))}
					</select>
				</label>
				<label>
					Ngưỡng đạt
					<input
						required
						type="number"
						min={1}
						step={1}
						value={draft.criteria.threshold || ""}
						onChange={(event) =>
							update("criteria", {
								...draft.criteria,
								threshold: Number(event.target.value),
							})
						}
						onInvalid={(event) =>
							event.currentTarget.setCustomValidity(
								"Ngưỡng đạt phải là số nguyên lớn hơn 0.",
							)
						}
						onInput={(event) => event.currentTarget.setCustomValidity("")}
					/>
				</label>
				<label className="profile-reward-wide">
					Mô tả
					<textarea
						rows={2}
						maxLength={500}
						value={draft.description}
						onChange={(event) => update("description", event.target.value)}
					/>
				</label>
				<label className="profile-reward-wide">
					Lời nhắn
					<textarea
						rows={2}
						maxLength={160}
						value={draft.message}
						onChange={(event) => update("message", event.target.value)}
					/>
					<small>
						{draft.message.length}/160 · Dùng {"{ten}, {ngay}, {phan_thuong}"}
					</small>
				</label>
				<div className="profile-reward-wide profile-reward-cosmetic">
					<label htmlFor={cosmeticId}>
						{draft.kind === "AVATAR_FRAME"
							? "Kiểu khung"
							: draft.kind === "AVATAR_PICTURE"
								? "Ảnh avatar"
								: "Biểu tượng"}
						{draft.kind === "AVATAR_FRAME" ? (
							<select
								id={cosmeticId}
								aria-label="Kiểu khung"
								value={draft.frameStyle ?? ""}
								onChange={(event) => update("frameStyle", event.target.value)}
							>
								{frameOptions.map((option) => (
									<option key={option.key} value={option.key}>
										{option.label}
									</option>
								))}
							</select>
						) : draft.kind === "AVATAR_PICTURE" ? (
							<select
								id={cosmeticId}
								aria-label="Ảnh avatar"
								value={draft.avatarKey ?? ""}
								onChange={(event) => update("avatarKey", event.target.value)}
							>
								{Array.from(
									{ length: 24 },
									(_, i) => `avatar-${String(i + 1).padStart(2, "0")}`,
								).map((key, i) => (
									<option key={key} value={key}>
										Ảnh {i + 1} ·{" "}
										{
											["Thường", "Hiếm", "Sử thi", "Huyền thoại"][
												Math.floor(i / 6)
											]
										}
									</option>
								))}
							</select>
						) : (
							<>
								<select
									id={cosmeticId}
									aria-label="Chọn biểu tượng"
									value={
										["", "★", "◆", "✓", "✦"].includes(draft.icon)
											? draft.icon
											: "existing"
									}
									onChange={(event) => {
										if (event.target.value !== "existing")
											update("icon", event.target.value);
									}}
								>
									<option value="">Mặc định</option>
									<option value="★">Ngôi sao</option>
									<option value="◆">Kim cương</option>
									<option value="✓">Hoàn thành</option>
									<option value="✦">Tỏa sáng</option>
									{!["", "★", "◆", "✓", "✦"].includes(draft.icon) && (
										<option value="existing">Biểu tượng hiện tại</option>
									)}
								</select>
								<input
									aria-label="Biểu tượng tùy chọn"
									maxLength={100}
									value={draft.icon}
									onChange={(event) => update("icon", event.target.value)}
								/>
							</>
						)}
					</label>
					<figure
						className="profile-reward-live"
						aria-label="Xem trước phần thưởng"
					>
						<Preview item={draft} />
						<span>{draft.name || "Tên phần thưởng"}</span>
					</figure>
				</div>
				<label className="profile-reward-check">
					<input
						type="checkbox"
						checked={draft.active}
						onChange={(event) => update("active", event.target.checked)}
					/>
					Bật phần thưởng
				</label>
				<details className="profile-reward-wide">
					<summary>Nâng cao</summary>
					<div className="profile-reward-fields">
						<label>
							Bắt đầu
							<input
								type="datetime-local"
								value={localTime(draft.validFrom)}
								onChange={(event) =>
									update(
										"validFrom",
										event.target.value
											? new Date(event.target.value).toISOString()
											: null,
									)
								}
							/>
						</label>
						<label>
							Kết thúc
							<input
								type="datetime-local"
								value={localTime(draft.validTo)}
								onChange={(event) =>
									update(
										"validTo",
										event.target.value
											? new Date(event.target.value).toISOString()
											: null,
									)
								}
							/>
						</label>
						<label>
							Lượt cấp tối đa
							<input
								type="number"
								min={0}
								step={1}
								placeholder="Không giới hạn"
								value={draft.maxGrants ?? ""}
								onChange={(event) =>
									update(
										"maxGrants",
										event.target.value === ""
											? null
											: Number(event.target.value),
									)
								}
								onInvalid={(event) =>
									event.currentTarget.setCustomValidity(
										"Lượt cấp tối đa phải là số nguyên từ 0.",
									)
								}
								onInput={(event) => event.currentTarget.setCustomValidity("")}
							/>
						</label>
						<label className="profile-reward-check">
							<input
								type="checkbox"
								checked={draft.oncePerUser}
								disabled={
									draft.grantedCount > 0 ||
									draft.criteria.type !== "STREAK_DAYS"
								}
								onChange={(event) =>
									update("oncePerUser", event.target.checked)
								}
							/>
							Một lần mỗi người
						</label>
						<small className="profile-reward-wide">
							Để trống thời hạn hoặc lượt cấp để không giới hạn. Chỉ chuỗi ngày
							có thể cấp lại mỗi chuỗi; không đổi cách cấp sau khi đã có người
							nhận.
						</small>
					</div>
				</details>
			</fieldset>
			<div className="profile-reward-actions">
				<Button type="submit" disabled={busy}>
					{busy ? "Đang lưu…" : "Lưu"}
				</Button>
				<Button
					type="button"
					variant="outline"
					disabled={busy}
					onClick={onClose}
				>
					Hủy
				</Button>
			</div>
		</form>
	);
}
export function ProfileRewardManager({ onChanged }: { onChanged: () => void }) {
	const { request } = useAppAccount();
	const [items, setItems] = useState<RewardDefinition[]>([]),
		[loading, setLoading] = useState(true),
		[failed, setFailed] = useState(false),
		[revision, setRevision] = useState(0);
	const [kind, setKind] = useState<RewardKind>("BADGE"),
		[editing, setEditing] = useState<RewardDefinition | null>(null),
		[deleting, setDeleting] = useState<string | null>(null);
	const [busy, setBusy] = useState(false),
		[message, setMessage] = useState(""),
		[error, setError] = useState("");
	const trigger = useRef<HTMLButtonElement | null>(null),
		confirming = useRef<HTMLFieldSetElement>(null),
		actionLock = useRef(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: revision retries the catalog read after failure.
	useEffect(() => {
		const abort = new AbortController();
		setLoading(true);
		setFailed(false);
		void request("/api/v1/admin/rewards", decodeDefinitions, {
			signal: abort.signal,
		})
			.then((rows) => {
				if (!abort.signal.aborted) setItems(rows);
			})
			.catch(() => {
				if (!abort.signal.aborted) setFailed(true);
			})
			.finally(() => {
				if (!abort.signal.aborted) setLoading(false);
			});
		return () => abort.abort();
	}, [request, revision]);
	useEffect(() => {
		if (deleting)
			confirming.current
				?.querySelector("button")
				?.focus({ preventScroll: true });
	}, [deleting]);
	function close() {
		setEditing(null);
		setDeleting(null);
		requestAnimationFrame(
			() => trigger.current?.isConnected && trigger.current.focus(),
		);
	}
	async function mutate(action: () => Promise<void>) {
		if (actionLock.current) return;
		actionLock.current = true;
		setBusy(true);
		setMessage("");
		setError("");
		try {
			await action();
			onChanged();
		} finally {
			actionLock.current = false;
			setBusy(false);
		}
	}
	async function save(draft: RewardDefinition) {
		await mutate(async () => {
			const saved = await request(
				`/api/v1/admin/rewards${draft._id ? `/${draft._id}` : ""}`,
				(value) => decodeDefinitions({ items: [value] })?.[0],
				{ method: draft._id ? "PATCH" : "POST", body: rewardPayload(draft) },
			);
			setItems((previous) =>
				draft._id
					? previous.map((item) => (item._id === saved._id ? saved : item))
					: [saved, ...previous],
			);
			setMessage("Đã lưu phần thưởng.");
			close();
		});
	}
	async function toggle(item: RewardDefinition) {
		try {
			await mutate(async () => {
				setItems((previous) =>
					previous.map((row) =>
						row._id === item._id ? { ...row, active: !item.active } : row,
					),
				);
				try {
					await request(`/api/v1/admin/rewards/${item._id}`, record, {
						method: "PATCH",
						body: { active: !item.active },
					});
					setMessage(
						item.active ? "Đã tắt phần thưởng." : "Đã bật phần thưởng.",
					);
				} catch (error) {
					setItems((previous) =>
						previous.map((row) => (row._id === item._id ? item : row)),
					);
					throw error;
				}
			});
		} catch (error) {
			setError(friendlyError(error));
		}
	}
	async function remove(item: RewardDefinition) {
		try {
			await mutate(async () => {
				const result = await request(
					`/api/v1/admin/rewards/${item._id}`,
					(value) => record(value),
					{ method: "DELETE" },
				);
				const feedback = deleteResultMessage(result);
				setItems((previous) => previous.filter((row) => row._id !== item._id));
				setMessage(feedback);
				setDeleting(null);
				setEditing(null);
				requestAnimationFrame(() =>
					document.getElementById("profile-reward-add")?.focus(),
				);
			});
		} catch (error) {
			setError(friendlyError(error));
		}
	}
	const visibleKinds = rewardKinds.filter(
		(option) => (option.value as string) !== "GOAL",
	);
	const visible = items.filter(
		(item) => item.kind === kind && (item.kind as string) !== "GOAL",
	);
	return (
		<section
			id="profile-reward-manager"
			className="profile-reward-manager"
			aria-label="Quản lý phần thưởng"
			aria-busy={busy}
		>
			<div className="profile-reward-toolbar">
				<fieldset className="profile-reward-kinds" disabled={busy}>
					<legend className="sr-only">Loại phần thưởng</legend>
					{visibleKinds.map((option) => (
						<button
							type="button"
							key={option.value}
							aria-pressed={kind === option.value}
							onClick={() => {
								setKind(option.value);
								setEditing(null);
								setDeleting(null);
								setError("");
							}}
						>
							{option.label}
						</button>
					))}
				</fieldset>
				<Button
					id="profile-reward-add"
					disabled={busy || loading || failed}
					onClick={(event) => {
						trigger.current = event.currentTarget;
						setEditing(newReward(kind));
						setDeleting(null);
					}}
				>
					<Plus size={16} aria-hidden="true" />
					Thêm
				</Button>
			</div>
			{message && <p role="status">{message}</p>}
			{error && <p role="alert">{error}</p>}
			{loading ? (
				<p role="status">Đang tải danh sách…</p>
			) : failed ? (
				<p role="alert">
					Chưa tải được phần thưởng.{" "}
					<Button onClick={() => setRevision((value) => value + 1)}>
						Thử lại
					</Button>
				</p>
			) : (
				<>
					{editing && !editing._id && (
						<RewardEditor
							key={`new-${kind}`}
							item={editing}
							busy={busy}
							onSave={save}
							onClose={close}
						/>
					)}
					{!visible.length && (
						<p>
							Chưa có{" "}
							{visibleKinds
								.find((option) => option.value === kind)
								?.label.toLocaleLowerCase("vi")}
							. Chọn Thêm để tạo.
						</p>
					)}
					<ul className="profile-reward-list">
						{visible.map((item) => (
							<li key={item._id}>
								<div className="profile-reward-row">
									<Preview item={item} />
									<div className="profile-reward-name">
										<strong title={item.name}>{item.name}</strong>
										<small>{rewardRequirement(item)}</small>
									</div>
									<button
										type="button"
										role="switch"
										aria-checked={item.active}
										aria-label={`Bật / Tắt ${item.name}`}
										disabled={busy || editing?._id === item._id}
										onClick={() => void toggle(item)}
									>
										{item.active ? "Bật" : "Tắt"}
									</button>
									<button
										type="button"
										aria-label={`Sửa ${item.name}`}
										aria-expanded={editing?._id === item._id}
										disabled={busy}
										onClick={(event) => {
											trigger.current = event.currentTarget;
											setEditing(editing?._id === item._id ? null : item);
											setDeleting(null);
										}}
									>
										<Pencil size={17} aria-hidden="true" />
									</button>
									<button
										type="button"
										aria-label={`Xóa ${item.name}`}
										aria-expanded={deleting === item._id}
										disabled={busy}
										onClick={(event) => {
											trigger.current = event.currentTarget;
											setDeleting(deleting === item._id ? null : item._id);
											setEditing(null);
										}}
									>
										<Trash2 size={17} aria-hidden="true" />
									</button>
								</div>
								{editing?._id === item._id && (
									<RewardEditor
										key={item._id}
										item={editing}
										busy={busy}
										onSave={save}
										onClose={close}
									/>
								)}
								{deleting === item._id && (
									<fieldset
										ref={confirming}
										className="profile-reward-confirm"
										aria-label={`Xác nhận xóa ${item.name}`}
										onKeyDown={(event) => {
											if (event.key === "Escape" && !busy) {
												event.preventDefault();
												close();
											}
										}}
									>
										<p>Xóa “{item.name}”?</p>
										<p>
											Nếu đã có người nhận thì mục sẽ được ẩn (lưu trữ), không
											xóa hẳn. Các mục mặc định cũng được lưu trữ.
										</p>
										<div className="profile-reward-actions">
											<Button variant="outline" disabled={busy} onClick={close}>
												Hủy
											</Button>
											<Button disabled={busy} onClick={() => void remove(item)}>
												{busy ? "Đang xử lý…" : "Xác nhận xóa"}
											</Button>
										</div>
									</fieldset>
								)}
							</li>
						))}
					</ul>
				</>
			)}
			<a className="profile-reward-full" href="/app/quan-tri/phan-thuong">
				Mở trang quản trị đầy đủ
			</a>
		</section>
	);
}
export function ProfileRewardsSection() {
	const auth = useLearningPage("/api/v1/auth/me", canManageRewards),
		[open, setOpen] = useState(false),
		[revision, setRevision] = useState(0);
	const toggle = useRef<HTMLButtonElement>(null);
	return (
		<Fragment>
			{auth.data === true && (
				<div className="profile-reward-management">
					<div className="profile-reward-heading">
						<h4>Quản lý phần thưởng</h4>
						<button
							ref={toggle}
							type="button"
							aria-expanded={open}
							aria-controls={open ? "profile-reward-manager" : undefined}
							onClick={() => setOpen((value) => !value)}
						>
							Quản lý
							<ChevronDown size={16} aria-hidden="true" />
						</button>
					</div>
					{open && (
						<ProfileRewardManager
							onChanged={() => setRevision((value) => value + 1)}
						/>
					)}
				</div>
			)}
			<AchievementsPanel key={revision} />
		</Fragment>
	);
}
