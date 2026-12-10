"use client";

import { useId } from "react";
import { SelectField } from "./ui-app/select-field";
import {
	type MeaningEnInput,
	validateMeaningText,
} from "@signvoice/api-client/dictionary-meaning";

export function EnglishMeaningFields({
	value,
	onChange,
	disabled = false,
}: {
	value?: MeaningEnInput;
	onChange: (value: MeaningEnInput) => void;
	disabled?: boolean;
}) {
	const id = useId();
	const draft = value ?? { text: "", source: "EDITOR", status: "DRAFT" };
	const error = draft.text ? validateMeaningText(draft.text) : undefined;
	return (
		<fieldset disabled={disabled} className="qt-field">
			<legend className="qt-field-label">Nghĩa tiếng Anh</legend>
			<label htmlFor={`${id}-text`}>Nội dung (tối đa 300 ký tự)</label>
			<textarea
				id={`${id}-text`}
				className="qt-field-textarea"
				rows={3}
				maxLength={300}
				value={draft.text}
				aria-invalid={!!error}
				aria-describedby={`${id}-help${error ? ` ${id}-error` : ""}`}
				onChange={(event) =>
					onChange({ ...draft, text: event.currentTarget.value })
				}
			/>
			<p id={`${id}-help`}>
				Tùy chọn. Bản AI cần biên tập viên kiểm tra trước khi chọn Đã duyệt. Sửa
				riêng nghĩa tiếng Anh giữ duyệt tiếng Việt.
			</p>
			{error && (
				<p id={`${id}-error`} role="alert" className="qt-field-error">
					{error}
				</p>
			)}
			<SelectField
				label="Nguồn nghĩa tiếng Anh"
				value={draft.source}
				disabled={disabled}
				options={[
					{ value: "EDITOR", label: "Biên tập viên (EDITOR)" },
					{ value: "AI_DRAFT", label: "AI (AI_DRAFT)" },
					{ value: "IMPORT", label: "Nhập dữ liệu (IMPORT)" },
				]}
				onChange={(source) =>
					onChange({ ...draft, source: source as MeaningEnInput["source"] })
				}
			/>
			<SelectField
				label="Trạng thái nghĩa tiếng Anh"
				value={draft.status}
				disabled={disabled}
				options={[
					{ value: "DRAFT", label: "Bản nháp (DRAFT)" },
					{ value: "APPROVED", label: "Đã duyệt (APPROVED)" },
				]}
				onChange={(status) =>
					onChange({ ...draft, status: status as MeaningEnInput["status"] })
				}
			/>
		</fieldset>
	);
}
