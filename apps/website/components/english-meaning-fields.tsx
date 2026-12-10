"use client";

import { useAdminCopy } from "../lib/i18n/admin-client";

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
	const { t: adminT, label: adminLabel } = useAdminCopy();
	const id = useId();
	const draft = value ?? { text: "", source: "EDITOR", status: "DRAFT" };
	const error = draft.text ? validateMeaningText(draft.text) : undefined;
	return (
		<fieldset disabled={disabled} className="qt-field">
			<legend className="qt-field-label">{adminT("englishMeaning")}</legend>
			<label htmlFor={`${id}-text`}>{adminT("englishMeaningTextLabel")}</label>
			<textarea
				id={`${id}-text`}
        lang="en"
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
				{adminT("englishMeaningHelp")}</p>
			{error && (
				<p id={`${id}-error`} role="alert" className="qt-field-error">
					{adminLabel(error)}
				</p>
			)}
			<SelectField
				label={adminT("englishMeaningSource")}
				value={draft.source}
				disabled={disabled}
				options={[
					{ value: "EDITOR", label: adminT("englishMeaningSourceEditor") },
					{ value: "AI_DRAFT", label: "AI (AI_DRAFT)" },
					{ value: "IMPORT", label: adminT("englishMeaningSourceImport") },
				]}
				onChange={(source) =>
					onChange({ ...draft, source: source as MeaningEnInput["source"] })
				}
			/>
			<SelectField
				label={adminT("englishMeaningStatusLabel")}
				value={draft.status}
				disabled={disabled}
				options={[
					{ value: "DRAFT", label: adminT("englishMeaningStatusDraft") },
					{ value: "APPROVED", label: adminT("englishMeaningStatusApproved") },
				]}
				onChange={(status) =>
					onChange({ ...draft, status: status as MeaningEnInput["status"] })
				}
			/>
		</fieldset>
	);
}
